const logsEl = document.getElementById('logs');
const originalLog = console.log;
const originalError = console.error;

function log(msg, type = 'info') {
    const div = document.createElement('div');
    div.textContent = `[${new Date().toLocaleTimeString()}] ${msg}`;
    if (type === 'error') div.style.color = '#ff4444';
    logsEl.appendChild(div);
    logsEl.scrollTop = logsEl.scrollHeight;

    // Log to real console using original methods to avoid recursion
    if (type === 'error') originalError.call(console, msg);
    else originalLog.call(console, msg);
}

// Override console
console.log = (msg) => log(msg, 'info');
console.error = (msg) => log(msg, 'error');

document.getElementById('copy-logs-btn').addEventListener('click', () => {
    const text = logsEl.innerText;
    navigator.clipboard.writeText(text).then(() => {
        alert('Logs copied to clipboard!');
    }).catch(err => {
        console.error('Failed to copy logs: ' + err);
    });
});

const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });

const startBtn = document.getElementById('start-btn');
const stopBtn = document.getElementById('stop-btn');
const statusEl = document.getElementById('status');
const englishOutput = document.getElementById('english-output');
const spanishOutput = document.getElementById('spanish-output');

let lastProcessedAudio = null;

document.getElementById('play-debug-btn').addEventListener('click', () => {
    if (!lastProcessedAudio) return;
    playAudio(lastProcessedAudio);
});

function playAudio(float32Array) {
    const audioCtx = new AudioContext({ sampleRate: 16000 });
    const buffer = audioCtx.createBuffer(1, float32Array.length, 16000);
    buffer.copyToChannel(float32Array, 0);
    const source = audioCtx.createBufferSource();
    source.buffer = buffer;
    source.connect(audioCtx.destination);
    source.start();
}

let audioContext = null;
let mediaStream = null;
let audioWorkletNode = null;
let audioBuffer = [];
const SAMPLE_RATE = 16000;
const BUFFER_DURATION_SEC = 10;
const BUFFER_SIZE = SAMPLE_RATE * BUFFER_DURATION_SEC;

// Worker Message Handling
let isWorkerBusy = false;

worker.onmessage = (event) => {
    const { status, message, original, translation } = event.data;

    if (status === 'loading') {
        statusEl.textContent = message;
    } else if (status === 'ready') {
        statusEl.textContent = 'Models loaded. Ready to capture.';
        startBtn.disabled = false;
    } else if (status === 'result') {
        isWorkerBusy = false; // Worker finished
        const { original, translation } = event.data;
        log(`Received result: "${original}" -> "${translation}"`);

        // Simple Append
        const pEn = document.createElement('p');
        pEn.textContent = original;
        englishOutput.appendChild(pEn);

        const pEs = document.createElement('p');
        pEs.textContent = translation;
        spanishOutput.appendChild(pEs);

        // Scroll the PANEL (parent)
        englishOutput.parentElement.scrollTop = englishOutput.parentElement.scrollHeight;
        spanishOutput.parentElement.scrollTop = spanishOutput.parentElement.scrollHeight;

    } else if (status === 'error') {
        isWorkerBusy = false;
        log('Worker Error: ' + message, 'error');
        statusEl.textContent = 'Error: ' + message;
    } else if (status === 'debug') {
        // Debug messages don't mean finished
        log('Worker Debug: ' + message);
        if (message === 'Model returned empty text.') {
            isWorkerBusy = false; // Treat empty as finished
        }
    }
};

// Initialize Worker
worker.postMessage({ type: 'load' });
startBtn.disabled = true; // Wait for load

startBtn.addEventListener('click', startCapture);
stopBtn.addEventListener('click', stopCapture);

// Inline AudioWorklet Processor to avoid path/loading issues
const workletCode = `
class AudioProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.bufferSize = 4096;
    this.buffer = new Float32Array(this.bufferSize);
    this.bytesWritten = 0;
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    if (input.length > 0) {
      // Downmix stereo to mono
      const channel0 = input[0];
      
      if (input.length > 1) {
          const channel1 = input[1];
          // Create a new array for mixed output
          // Note: Creating arrays in process() is bad for GC, but for this prototype it's safer than managing a shared buffer for now.
          // Optimization: We could reuse a buffer if we knew the block size (usually 128).
          const mixed = new Float32Array(channel0.length);
          for (let i = 0; i < channel0.length; i++) {
              mixed[i] = (channel0[i] + channel1[i]) / 2;
          }
          this.port.postMessage(mixed);
      } else {
          this.port.postMessage(channel0);
      }
    }
    return true;
  }
}
registerProcessor('audio-processor', AudioProcessor);
`;

const workletBlob = new Blob([workletCode], { type: 'application/javascript' });
const workletUrl = URL.createObjectURL(workletBlob);

async function startCapture() {
    try {
        statusEl.textContent = 'Requesting microphone access...';

        // 1. Get Audio via Microphone (Ambient/Speaker output)
        // We use the mic to capture the speakers (loopback via air)
        mediaStream = await navigator.mediaDevices.getUserMedia({
            audio: {
                echoCancellation: false, // Important: Don't cancel the speaker audio!
                noiseSuppression: false, // Let the model handle noise
                autoGainControl: true,   // Helpful for mic levels
                sampleRate: SAMPLE_RATE  // Try to request 16k, but we handle resampling anyway
            },
            video: false
        });

        statusEl.textContent = 'Microphone connected. Starting processor...';

        // 2. Setup Audio Context (Native Rate)
        audioContext = new AudioContext();
        // Do not force sampleRate here, let it be native (e.g. 44.1k or 48k) to avoid browser bugs

        // 3. Create Source
        const source = audioContext.createMediaStreamSource(mediaStream);

        // 4. Load AudioWorklet (from Blob)
        await audioContext.audioWorklet.addModule(workletUrl);
        audioWorkletNode = new AudioWorkletNode(audioContext, 'audio-processor');

        // 5. Connect
        source.connect(audioWorkletNode);
        // Do not connect to destination to avoid feedback/echo

        const volumeLevelEl = document.getElementById('volume-level');

        // 6. Handle Audio Data
        audioWorkletNode.port.onmessage = (event) => {
            const float32Array = event.data;
            audioBuffer.push(...float32Array);

            // Update Volume Meter
            let sum = 0;
            for (let i = 0; i < float32Array.length; i++) {
                sum += float32Array[i] * float32Array[i];
            }
            const rms = Math.sqrt(sum / float32Array.length);
            const volume = Math.min(100, rms * 1000);
            volumeLevelEl.style.height = volume + '%'; // Vertical meter now
        };

        // Start processing loop
        if (processingInterval) clearInterval(processingInterval);
        // 3 seconds chunks (Hyper-fast API mode)
        processingInterval = setInterval(processAudio, 3000);

        // UI Updates
        startBtn.disabled = true;
        stopBtn.disabled = false;
        statusEl.textContent = 'Listening... (Text will appear every 3 seconds)';

        // Handle stream stop
        mediaStream.getAudioTracks()[0].onended = stopCapture;

    } catch (err) {
        console.error(err);
        statusEl.textContent = 'Error: ' + err.message;
        if (mediaStream) stopCapture();
    }
}

let processingInterval = null;

async function resampleTo16k(audioData, sampleRate) {
    if (sampleRate === 16000) return audioData;
    // Use OfflineAudioContext for high-quality resampling
    const offlineCtx = new OfflineAudioContext(1, audioData.length * 16000 / sampleRate, 16000);
    const buffer = offlineCtx.createBuffer(1, audioData.length, sampleRate);
    buffer.copyToChannel(audioData, 0);

    const source = offlineCtx.createBufferSource();
    source.buffer = buffer;
    source.connect(offlineCtx.destination);
    source.start();

    const renderedBuffer = await offlineCtx.startRendering();
    return renderedBuffer.getChannelData(0);
}

function normalize(audio) {
    let max = 0;
    for (let i = 0; i < audio.length; i++) {
        if (Math.abs(audio[i]) > max) max = Math.abs(audio[i]);
    }
    if (max === 0) return audio;

    const factor = 0.9 / max; // Normalize to 0.9
    for (let i = 0; i < audio.length; i++) {
        audio[i] *= factor;
    }
    return audio;
    return audio;
}

function trimSilence(audio, threshold = 0.01) {
    let startIndex = 0;
    // Find first sample above threshold
    for (let i = 0; i < audio.length; i++) {
        if (Math.abs(audio[i]) > threshold) {
            startIndex = i;
            break;
        }
    }

    // Keep a small "head" of silence (e.g. 0.1s) so we don't cut the attack of the first word
    const headSamples = Math.floor(0.1 * 16000);
    startIndex = Math.max(0, startIndex - headSamples);

    if (startIndex === 0) return audio;

    log(`Trimmed ${startIndex} samples of leading silence.`);
    return audio.slice(startIndex);
}

// --- Cloud API Helpers ---

function floatTo16BitPCM(output, offset, input) {
    for (let i = 0; i < input.length; i++, offset += 2) {
        const s = Math.max(-1, Math.min(1, input[i]));
        output.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
    }
}

function writeString(view, offset, string) {
    for (let i = 0; i < string.length; i++) {
        view.setUint8(offset + i, string.charCodeAt(i));
    }
}

function encodeWAV(samples, sampleRate = 16000) {
    const buffer = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(buffer);

    // RIFF identifier
    writeString(view, 0, 'RIFF');
    // file length
    view.setUint32(4, 36 + samples.length * 2, true);
    // RIFF type
    writeString(view, 8, 'WAVE');
    // format chunk identifier
    writeString(view, 12, 'fmt ');
    // format chunk length
    view.setUint32(16, 16, true);
    // sample format (raw)
    view.setUint16(20, 1, true);
    // channel count
    view.setUint16(22, 1, true);
    // sample rate
    view.setUint32(24, sampleRate, true);
    // byte rate (sample rate * block align)
    view.setUint32(28, sampleRate * 2, true);
    // block align (channel count * bytes per sample)
    view.setUint16(32, 2, true);
    // bits per sample
    view.setUint16(34, 16, true);
    // data chunk identifier
    writeString(view, 36, 'data');
    // data chunk length
    view.setUint32(40, samples.length * 2, true);

    floatTo16BitPCM(view, 44, samples);

    return new Blob([view], { type: 'audio/wav' });
}

async function transcribeOpenAI(audioData, apiKey) {
    const wavBlob = encodeWAV(audioData, 16000);
    const formData = new FormData();
    formData.append('file', wavBlob, 'audio.wav');
    formData.append('model', 'whisper-1');
    formData.append('language', 'en'); // Force English for now

    const response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${apiKey}`
        },
        body: formData
    });

    if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error?.message || 'API Error');
    }

    const data = await response.json();
    return data.text;
}

// API Key Persistence
const apiKeyInput = document.getElementById('api-key');
if (localStorage.getItem('openai_api_key')) {
    apiKeyInput.value = localStorage.getItem('openai_api_key');
}
apiKeyInput.addEventListener('input', (e) => {
    localStorage.setItem('openai_api_key', e.target.value.trim());
});

async function processAudio() {
    try {
        if (audioBuffer.length === 0) return;

        // Calculate RMS for logging
        let sum = 0;
        for (let i = 0; i < audioBuffer.length; i++) {
            sum += audioBuffer[i] * audioBuffer[i];
        }
        const rms = Math.sqrt(sum / audioBuffer.length);

        log(`Processing chunk: ${audioBuffer.length} samples. Rate: ${audioContext.sampleRate}Hz. RMS: ${rms.toFixed(5)}`);

        if (rms < 0.001) {
            log('Chunk too quiet (Silence). Skipping.');
            // Keep the last 0.5s for context even if silence?
            // Better to just clear if it's pure silence to avoid noise buildup
            audioBuffer = [];
            return;
        }

        statusEl.textContent = 'Transcribing...';

        // 1. Resample to 16000Hz using OfflineAudioContext
        const rawData = new Float32Array(audioBuffer);
        let data = await resampleTo16k(rawData, audioContext.sampleRate);

        // 2. Normalize
        data = normalize(data);

        // 3. Trim Leading Silence (VAD-lite)
        // LATERAL THINKING: Disable trimming.
        // It might be cutting off the start of words if the threshold is wrong.
        // const originalLength = data.length;
        // data = trimSilence(data, 0.01);

        // if (data.length < 16000) { // If less than 1s left after trimming, skip
        //     log('Chunk mostly silence after trimming. Skipping.');
        //     // But keep buffer for overlap?
        //     // No, if it's silence, we don't need it for overlap usually.
        //     // But let's be safe and keep the raw buffer logic below.
        // }

        // Store for debugging
        lastProcessedAudio = data;
        document.getElementById('play-debug-btn').disabled = false;

        // Calculate Resampled RMS to verify integrity
        let sumResampled = 0;
        for (let i = 0; i < data.length; i++) {
            sumResampled += data[i] * data[i];
        }
        const rmsResampled = Math.sqrt(sumResampled / data.length);
        log(`Resampled stats: Length=${data.length}, RMS=${rmsResampled.toFixed(5)}, First 5=[${data.slice(0, 5).map(n => n.toFixed(4)).join(',')}]`);

        // 4. Check for API Key
        const apiKey = document.getElementById('api-key').value.trim();
        const doTranslate = document.getElementById('translate-toggle').checked;

        if (apiKey) {
            // --- CLOUD API MODE ---
            log(`Sending ${data.length} samples to OpenAI API...`);
            try {
                const text = await transcribeOpenAI(data, apiKey);
                log(`API Result: "${text}"`);

                if (!text || text.trim().length === 0) return;

                // Simple Translation (Mock or use another API call? For now just show text)
                // Ideally we would call ChatCompletion for translation, but let's stick to Transcription first.
                // Or we can send the text to the Worker for translation!

                if (doTranslate) {
                    worker.postMessage({
                        type: 'process',
                        data: {
                            textOnly: true, // New flag to just translate text
                            text: text,
                            translate: true
                        }
                    });
                } else {
                    // Direct update
                    const div = document.createElement('div');
                    div.className = 'message';
                    div.innerHTML = `<p class="english">${text}</p><p class="spanish" style="color:#666">(Translation disabled)</p>`;
                    englishOutput.appendChild(div);
                    // Scroll the PANEL (parent), not the div
                    englishOutput.parentElement.scrollTop = englishOutput.parentElement.scrollHeight;
                }

            } catch (err) {
                log(`API Error: ${err.message}`, 'error');
            }
        } else {
            // --- LOCAL WORKER MODE ---
            isWorkerBusy = true;
            worker.postMessage({
                type: 'process',
                data: {
                    audio: data,
                    translate: doTranslate
                }
            });
        }

        // 5. Overlap Logic: Keep last 2.0 seconds of ORIGINAL audio
        // Increased to 2s for better boundary handling with 15s chunks
        const overlapSamples = Math.floor(2.0 * audioContext.sampleRate);
        if (audioBuffer.length > overlapSamples) {
            audioBuffer = audioBuffer.slice(audioBuffer.length - overlapSamples);
            log(`Kept ${audioBuffer.length} samples for overlap.`);
        } else {
            audioBuffer = [];
        }

        // Reset status after a moment
        setTimeout(() => {
            if (!startBtn.disabled) return; // If stopped
            statusEl.textContent = 'Listening...';
        }, 1000);

    } catch (err) {
        log('Error in processAudio: ' + err.message, 'error');
        audioBuffer = [];
    }
}

function sendToWorker(isFinal) {
    // Deprecated
}

function stopCapture() {
    if (mediaStream) {
        mediaStream.getTracks().forEach(track => track.stop());
        mediaStream = null;
    }
    if (audioContext) {
        audioContext.close();
        audioContext = null;
    }
    if (processingInterval) {
        clearInterval(processingInterval);
        processingInterval = null;
    }

    startBtn.disabled = false;
    stopBtn.disabled = true;
    statusEl.textContent = 'Stopped.';
}


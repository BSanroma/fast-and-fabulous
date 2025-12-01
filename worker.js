import { pipeline, env } from '@xenova/transformers';

// Skip local model checks to fetch from Hugging Face Hub
env.allowLocalModels = false;

let transcriber = null;
let translator = null;

self.onmessage = async (event) => {
    const { type, data } = event.data;

    if (type === 'load') {
        try {
            // Load Transcriber
            // Final Client-Side Attempt: Distil-Whisper (Official) + WebGPU
            self.postMessage({ status: 'loading', message: 'Loading Distil-Whisper (small.en) with WebGPU...' });

            transcriber = await pipeline('automatic-speech-recognition', 'distil-whisper/distil-small.en', {
                device: 'webgpu',
            });

            self.postMessage({ status: 'loading', message: 'Loading Opus-MT (Translation)...' });
            translator = await pipeline('translation', 'Xenova/opus-mt-en-es', {
                device: 'webgpu',
            });
            translator = await pipeline('translation', 'Xenova/opus-mt-en-es');

            self.postMessage({ status: 'ready' });
        } catch (err) {
            self.postMessage({ status: 'error', message: err.message });
        }
    } else if (type === 'process') {
        if (!transcriber || !translator) return;

        const { audio, translate, textOnly, text } = data;

        try {
            let originalText = text;

            if (!textOnly) {
                // Transcribe Audio
                const result = await transcriber(audio, {
                    language: 'english',
                    task: 'transcribe',
                });
                originalText = result.text.trim();
            }

            if (originalText && originalText.length > 0) {
                let translation = '';

                if (translate) {
                    // Translate
                    const translationResult = await translator(originalText);
                    translation = translationResult[0].translation_text;
                } else {
                    translation = '(Translation disabled)';
                }

                self.postMessage({
                    status: 'result',
                    original: originalText,
                    translation: translation
                });
            } else if (!textOnly) {
                self.postMessage({
                    status: 'debug',
                    message: 'Model returned empty text.'
                });
            }
        } catch (err) {
            console.error(err);
            self.postMessage({ status: 'error', message: err.message });
        }
    }
};

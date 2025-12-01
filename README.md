# 🏎️ Fast and Fabulous: The English to Spanish Realtime Audio Transcriptor and Translator

**Fast and Fabulous** is a high-performance, browser-based real-time audio translator. It combines the power of Cloud AI (OpenAI Whisper) with the privacy of Local AI (Transformers.js) to deliver instant English transcription and Spanish translation.

**Created for the community by Bernat Sanromà** ([hola@bernatsanroma.net](mailto:hola@bernatsanroma.net))

## 🚀 Features

*   **Hybrid Architecture**:
    *   **Transcription**: Uses OpenAI Whisper API for <3s latency and professional accuracy.
    *   **Translation**: Uses local `Xenova/opus-mt-en-es` model (running on your GPU) for free, instant translation.
*   **Hyper-Real-Time**: Optimized for speed (3-second chunks).
*   **Privacy-First**: Your API Key is stored **only in your browser** (`localStorage`). It is never sent to any backend server.
*   **Cross-Platform**: Runs in any modern web browser (Chrome, Edge, Safari) with WebGPU support.

## 🛠️ Installation (Local)

1.  Clone the repository.
2.  Install dependencies:
    ```bash
    npm install
    ```
3.  Run the development server:
    ```bash
    npm run dev
    ```
4.  Open `http://localhost:5173` in your browser.

## 🌍 How to Share (Deployment)

Since this is a static application, you can deploy it for free on **Vercel**, **Netlify**, or **GitHub Pages**.

### Deploy to Vercel (Recommended)
1.  Push this code to a GitHub repository.
2.  Go to [Vercel.com](https://vercel.com) and import the repository.
3.  Click **Deploy**.
4.  Share the URL!

### 🔒 Security Note for Sharing
**It is safe to share the deployed URL.**
*   The API Key input field will be **empty** for anyone else who visits the site.
*   Your API Key is stored in **your** browser's Local Storage.
*   Other users will need to enter **their own** OpenAI API Key to use the "Turbo" mode (Cloud API).
*   If they don't have a key, the app will fall back to the Local Mode (slower, but free).

## 🏗️ Tech Stack
*   **Vite**
*   **OpenAI API** (Whisper-1)
*   **Transformers.js** (Local Inference)
*   **WebGPU** (Hardware Acceleration)

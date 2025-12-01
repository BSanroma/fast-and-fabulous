# 🗺️ Roadmap: Fast and Fabulous V2

We have built a Ferrari, but even Ferraris get upgrades. Here is the technical roadmap for the next version of **Fast and Fabulous**, based on community feedback and architectural analysis.

## 1. Smart VAD (Voice Activity Detection) 🧠
**Current Status:** Simple RMS threshold (Volume-based).
**The Problem:** It cuts off quiet speech or lets through loud noise (typing, breathing), wasting OpenAI API credits.
**The Solution:** Implement **`@ricky0123/vad-web`**.
*   **Why?** It uses a tiny ML model to detect *human speech* specifically.
*   **Benefit:** Zero API calls when you are silent. Saves money and reduces hallucinations.

## 2. Next-Gen Translation Models 🌍
**Current Status:** `Xenova/opus-mt-en-es` (Lightweight, ~80MB).
**The Problem:** Good for casual conversation, but struggles with complex grammar or slang.
**The Solution:** Explore **`facebook/nllb-200-distilled-600M`**.
*   **Why?** "No Language Left Behind" is Meta's state-of-the-art multilingual model.
*   **Trade-off:** It is much larger (~1GB). We need to verify if it runs smoothly in the browser without crashing the tab.
*   **Strategy:** Add a "High Quality" toggle in settings to load this heavier model on demand.

## 3. Context-Aware Stitching 🧵
**Current Status:** Fixed 2-second audio overlap.
**The Problem:** Sometimes words are repeated or cut at the boundary between chunks.
**The Solution:** Text-based Deduplication.
*   **Logic:** Compare the end of `Chunk N` with the start of `Chunk N+1`. If words overlap perfectly (e.g., "Hello world" -> "world today"), merge them intelligently.
*   **Benefit:** A seamless, continuous stream of text like a movie subtitle.

## 4. Mobile Support 📱
**Current Status:** Desktop optimized.
**The Goal:** Optimize the UI and Audio Context for iOS/Android browsers to allow "Walkie-Talkie" mode.

import OpenAI from "openai";
import { CONFIG } from "../config.js";
import { log } from "../utils/logger.js";

/**
 * OpenAI integration for voice capabilities
 * Provides speech-to-text and text-to-speech functionality
 */
export class OpenAIVoiceService {
    private openai: OpenAI | null = null;

    constructor() {
        if (CONFIG.OPENAI_API_KEY) {
            this.openai = new OpenAI({
                apiKey: CONFIG.OPENAI_API_KEY,
            });
            log.success("✅ OpenAI voice service initialized");
        } else {
            log.warn("⚠️  OpenAI API key not set. Voice features will be simulated.");
        }
    }

    /**
     * Convert speech audio to text (STT)
     * @param audioBuffer Audio buffer in supported format (mp3, mp4, mpeg, mpga, m4a, wav, webm)
     */
    async transcribeAudio(audioBuffer: Buffer, language?: string): Promise<string> {
        try {
            if (!this.openai) {
                log.warn("OpenAI not configured, returning mock transcription");
                return "Sample transcription text";
            }

            // Create a File-like object from the buffer
            const audioFile = new File([audioBuffer], "audio.wav", { type: "audio/wav" });

            const transcription = await this.openai.audio.transcriptions.create({
                file: audioFile,
                model: "whisper-1",
                language: language || "en",
                response_format: "text",
            });

            log.info(`🎤 Transcribed: "${transcription}"`);
            return transcription as string;
        } catch (error: any) {
            log.error(`Transcription error: ${error.message}`);
            throw error;
        }
    }

    /**
     * Convert text to speech audio (TTS)
     * @param text Text to convert to speech
     * @param voice Voice to use (alloy, echo, fable, onyx, nova, shimmer)
     */
    async textToSpeech(
        text: string,
        voice: "alloy" | "echo" | "fable" | "onyx" | "nova" | "shimmer" = "alloy"
    ): Promise<Buffer> {
        try {
            if (!this.openai) {
                log.warn("OpenAI not configured, returning mock audio");
                return Buffer.from([]);
            }

            const mp3 = await this.openai.audio.speech.create({
                model: "tts-1",
                voice: voice,
                input: text,
            });

            const buffer = Buffer.from(await mp3.arrayBuffer());

            log.info(`🔊 Generated speech: "${text.substring(0, 50)}..."`);
            return buffer;
        } catch (error: any) {
            log.error(`Text-to-speech error: ${error.message}`);
            throw error;
        }
    }

    /**
     * Stream text to speech for real-time playback
     */
    async *streamTextToSpeech(
        text: string,
        voice: "alloy" | "echo" | "fable" | "onyx" | "nova" | "shimmer" = "alloy"
    ): AsyncGenerator<Buffer> {
        try {
            if (!this.openai) {
                log.warn("OpenAI not configured");
                return;
            }

            const response = await this.openai.audio.speech.create({
                model: "tts-1",
                voice: voice,
                input: text,
            });

            // Stream the audio data
            const stream = response.body;
            if (!stream) return;

            const reader = stream.getReader();

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                yield Buffer.from(value);
            }

            log.info(`🔊 Streamed speech completed`);
        } catch (error: any) {
            log.error(`Streaming TTS error: ${error.message}`);
            throw error;
        }
    }

    /**
     * Get AI chat completion for conversational AI
     */
    async getChatCompletion(
        messages: Array<{ role: "system" | "user" | "assistant"; content: string }>
    ): Promise<string> {
        try {
            if (!this.openai) {
                log.warn("OpenAI not configured, returning mock response");
                return "I'm here to help! However, OpenAI is not configured.";
            }

            const completion = await this.openai.chat.completions.create({
                model: "gpt-4-turbo-preview",
                messages: messages,
                temperature: 0.7,
                max_tokens: 500,
            });

            const response = completion.choices[0]?.message?.content || "";

            log.info(`🤖 AI response: "${response.substring(0, 50)}..."`);
            return response;
        } catch (error: any) {
            log.error(`Chat completion error: ${error.message}`);
            throw error;
        }
    }

    /**
     * Enhanced voice agent with AI reasoning
     * Combines STT, AI reasoning, and TTS
     */
    async processVoiceQuery(
        audioBuffer: Buffer,
        conversationHistory: Array<{ role: "system" | "user" | "assistant"; content: string }> = []
    ): Promise<{ transcript: string; response: string; audioResponse: Buffer }> {
        try {
            // Step 1: Transcribe audio to text
            const transcript = await this.transcribeAudio(audioBuffer);

            // Step 2: Get AI response
            const messages = [
                {
                    role: "system" as const,
                    content: `You are a helpful AI assistant for ${CONFIG.BUSINESS_INFO}. Be concise and friendly.`,
                },
                ...conversationHistory,
                { role: "user" as const, content: transcript },
            ];

            const response = await this.getChatCompletion(messages);

            // Step 3: Convert response to speech
            const audioResponse = await this.textToSpeech(response);

            return {
                transcript,
                response,
                audioResponse,
            };
        } catch (error: any) {
            log.error(`Voice query processing error: ${error.message}`);
            throw error;
        }
    }
}

import { log } from "../utils/logger.js";
import { TelephonyService } from "./telephony.js";
import type { PhoneCall } from "./telephony.js";
import { EscalationManager } from "./escalation.js";
import { KnowledgeBase } from "../knowledge.js";
import { CONFIG } from "../config.js";

export interface VoiceInteraction {
    callId: string;
    transcript: string;
    response: string;
    timestamp: Date;
    escalated: boolean;
}

/**
 * VoiceAgent handles voice interactions over phone calls
 * Integrates speech-to-text, AI processing, and text-to-speech
 */
export class VoiceAgent {
    private telephonyService: TelephonyService;
    private escalationManager: EscalationManager;
    private knowledgeBase: KnowledgeBase;
    private interactions: Map<string, VoiceInteraction[]> = new Map();

    constructor(
        telephonyService: TelephonyService,
        escalationManager: EscalationManager,
        knowledgeBase: KnowledgeBase
    ) {
        this.telephonyService = telephonyService;
        this.escalationManager = escalationManager;
        this.knowledgeBase = knowledgeBase;
    }

    /**
     * Handle incoming phone call with AI agent
     */
    async handlePhoneCall(phoneNumber: string, callId: string): Promise<boolean> {
        try {
            // Create phone call session
            const call = await this.telephonyService.handleIncomingCall(
                phoneNumber,
                callId
            );

            if (!call) {
                return false;
            }

            // Play greeting
            await this.speak(call, this.getGreeting());

            // Initialize interaction history
            this.interactions.set(callId, []);

            log.success(`🤖 Voice agent ready for call ${callId}`);
            return true;
        } catch (error: any) {
            log.error(`Failed to handle phone call: ${error.message}`);
            return false;
        }
    }

    /**
     * Process voice input from caller
     */
    async processVoiceInput(callId: string, transcript: string): Promise<void> {
        try {
            const call = this.telephonyService.getCall(callId);

            if (!call) {
                log.warn(`Call ${callId} not found`);
                return;
            }

            log.info(`🎤 Caller said: "${transcript}"`);

            // Check knowledge base first
            const answer = this.knowledgeBase.findAnswer(transcript);

            if (answer) {
                // Found answer in knowledge base
                await this.speak(call, answer);

                this.recordInteraction(callId, transcript, answer, false);
                log.success(`✅ Answered from knowledge base`);
            } else {
                // Need to escalate to human supervisor
                await this.handleEscalation(call, transcript);
            }
        } catch (error: any) {
            log.error(`Failed to process voice input: ${error.message}`);
        }
    }

    /**
     * Handle escalation during voice call
     */
    private async handleEscalation(
        call: PhoneCall,
        question: string
    ): Promise<void> {
        try {
            log.warn(`❓ Escalating call from ${call.phoneNumber}`);

            // Inform caller
            await this.speak(
                call,
                "Let me check with my supervisor to get you the most accurate information. Please hold for just a moment."
            );

            // Create escalation
            const escalation = await this.escalationManager.createEscalation(
                call.participantIdentity,
                call.phoneNumber,
                question,
                `Voice call from ${call.phoneNumber}`
            );

            this.recordInteraction(call.callId, question, "ESCALATED", true);

            log.info(`⏳ Call on hold, waiting for supervisor response...`);

            // In production, you might:
            // 1. Play hold music
            // 2. Transfer call to supervisor
            // 3. Wait for supervisor response and relay back
        } catch (error: any) {
            log.error(`Escalation failed: ${error.message}`);
            await this.speak(
                call,
                "I apologize, we're experiencing technical difficulties. Please try again later or visit our website."
            );
        }
    }

    /**
     * Relay supervisor response back to caller
     */
    async relaySupervisorResponse(
        callId: string,
        response: string
    ): Promise<void> {
        try {
            const call = this.telephonyService.getCall(callId);

            if (!call) {
                log.warn(`Call ${callId} not found`);
                return;
            }

            await this.speak(
                call,
                `Thank you for holding. Here's what I found out: ${response}. Is there anything else I can help you with?`
            );

            log.success(`✅ Supervisor response relayed to caller`);
        } catch (error: any) {
            log.error(`Failed to relay response: ${error.message}`);
        }
    }

    /**
     * Transfer call to human supervisor
     */
    async transferToSupervisor(
        callId: string,
        supervisorPhone: string
    ): Promise<boolean> {
        try {
            const call = this.telephonyService.getCall(callId);

            if (!call) {
                return false;
            }

            await this.speak(
                call,
                "I'm transferring you to a specialist who can better assist you. Please hold."
            );

            const transferred = await this.telephonyService.transferCallToSupervisor(
                callId,
                supervisorPhone
            );

            if (transferred) {
                log.success(`✅ Call ${callId} transferred to supervisor`);
            }

            return transferred;
        } catch (error: any) {
            log.error(`Failed to transfer call: ${error.message}`);
            return false;
        }
    }

    /**
     * End phone call
     */
    async endCall(callId: string): Promise<void> {
        try {
            const call = this.telephonyService.getCall(callId);

            if (call) {
                await this.speak(call, "Thank you for calling. Have a great day!");
                await new Promise((resolve) => setTimeout(resolve, 2000));
            }

            await this.telephonyService.endCall(callId);

            // Log interaction summary
            const interactions = this.interactions.get(callId);
            if (interactions) {
                log.info(`📊 Call summary: ${interactions.length} interactions`);
                this.interactions.delete(callId);
            }
        } catch (error: any) {
            log.error(`Failed to end call: ${error.message}`);
        }
    }

    /**
     * Speak text to caller (Text-to-Speech)
     */
    private async speak(call: PhoneCall, text: string): Promise<void> {
        try {
            log.info(`🔊 Speaking: "${text}"`);

            // In production, this would use:
            // 1. LiveKit's text-to-speech integration
            // 2. OpenAI TTS API
            // 3. ElevenLabs, Google Cloud TTS, Azure TTS, etc.

            // For now, we just log
            // Real implementation would send audio to the LiveKit room
        } catch (error: any) {
            log.error(`Failed to speak: ${error.message}`);
        }
    }

    /**
     * Get greeting message
     */
    private getGreeting(): string {
        return `Thank you for calling ${CONFIG.BUSINESS_INFO.split("\n")[1]
            }. How can I help you today?`;
    }

    /**
     * Record interaction for analytics
     */
    private recordInteraction(
        callId: string,
        transcript: string,
        response: string,
        escalated: boolean
    ): void {
        const interactions = this.interactions.get(callId) || [];

        interactions.push({
            callId,
            transcript,
            response,
            timestamp: new Date(),
            escalated,
        });

        this.interactions.set(callId, interactions);
    }

    /**
     * Get call interactions
     */
    getCallInteractions(callId: string): VoiceInteraction[] {
        return this.interactions.get(callId) || [];
    }

    /**
     * Get statistics
     */
    getStats() {
        const allInteractions = Array.from(this.interactions.values()).flat();
        const escalated = allInteractions.filter((i) => i.escalated).length;

        return {
            totalCalls: this.interactions.size,
            totalInteractions: allInteractions.length,
            escalatedInteractions: escalated,
            escalationRate:
                allInteractions.length > 0
                    ? Math.round((escalated / allInteractions.length) * 100)
                    : 0,
        };
    }
}

/**
 * Telephony Integration Examples
 * 
 * This file demonstrates how to use the telephony features
 * with the Human-in-the-Loop AI system
 */

import {
    telephonyService,
    voiceAgent,
    escalationManager,
    supervisorService
} from './agent.js';
import { OpenAIVoiceService } from './services/openai-voice.js';
import { log } from './utils/logger.js';

// Initialize OpenAI voice service
const openaiVoice = new OpenAIVoiceService();

/**
 * Example 1: Handle incoming phone call
 */
export async function handleIncomingCall(phoneNumber: string) {
    log.info("=".repeat(60));
    log.info("Example 1: Incoming Phone Call");
    log.info("=".repeat(60));

    const callId = `call_${Date.now()}`;

    // 1. Accept incoming call
    const call = await telephonyService.handleIncomingCall(phoneNumber, callId);

    if (!call) {
        log.error("Failed to handle incoming call");
        return;
    }

    // 2. Initialize voice agent for this call
    await voiceAgent.handlePhoneCall(phoneNumber, callId);

    // 3. Simulate customer speaking (in production, this comes from LiveKit audio stream)
    const customerQuestions = [
        "What are your hours?",
        "Do you offer balayage?",
        "How much does it cost?"
    ];

    for (const question of customerQuestions) {
        await voiceAgent.processVoiceInput(callId, question);
        await new Promise(resolve => setTimeout(resolve, 2000));
    }

    // 4. End call
    await voiceAgent.endCall(callId);

    log.success("✅ Call completed\n");
}

/**
 * Example 2: Make outbound call to follow up with customer
 */
export async function makeFollowUpCall(phoneNumber: string, message: string) {
    log.info("=".repeat(60));
    log.info("Example 2: Outbound Follow-up Call");
    log.info("=".repeat(60));

    // 1. Create room for outbound call
    const roomName = `followup_${Date.now()}`;

    // 2. Make outbound call
    const call = await telephonyService.makeOutboundCall(phoneNumber, roomName);

    if (!call) {
        log.error("Failed to make outbound call");
        return;
    }

    // 3. Play message (in production, use TTS)
    log.info(`🔊 Playing message: "${message}"`);

    // 4. Wait for customer response (optional)
    await new Promise(resolve => setTimeout(resolve, 3000));

    // 5. End call
    await telephonyService.endCall(call.callId);

    log.success("✅ Follow-up call completed\n");
}

/**
 * Example 3: Transfer call to human supervisor
 */
export async function escalateToHumanSupervisor(callId: string, reason: string) {
    log.info("=".repeat(60));
    log.info("Example 3: Call Transfer to Supervisor");
    log.info("=".repeat(60));

    const call = telephonyService.getCall(callId);

    if (!call) {
        log.error("Call not found");
        return;
    }

    // 1. Create escalation
    const escalation = await escalationManager.createEscalation(
        call.participantIdentity,
        call.phoneNumber,
        reason,
        "Voice call escalation"
    );

    log.info(`Created escalation: ${escalation.id}`);

    // 2. Get available supervisor
    const supervisors = supervisorService.getAvailableSupervisors();

    if (supervisors.length === 0) {
        log.warn("No supervisors available");
        return;
    }

    // 3. Transfer call to supervisor
    const supervisorPhone = "+1234567899"; // Supervisor's phone
    await voiceAgent.transferToSupervisor(callId, supervisorPhone);

    log.success("✅ Call transferred to supervisor\n");
}

/**
 * Example 4: Using OpenAI for enhanced voice AI
 */
export async function handleCallWithOpenAI(callId: string, audioBuffer: Buffer) {
    log.info("=".repeat(60));
    log.info("Example 4: OpenAI-Enhanced Voice Call");
    log.info("=".repeat(60));

    try {
        // 1. Process audio with OpenAI (STT + AI + TTS)
        const result = await openaiVoice.processVoiceQuery(audioBuffer, []);

        log.info(`Customer said: "${result.transcript}"`);
        log.info(`AI responded: "${result.response}"`);

        // 2. Play audio response to customer (via LiveKit)
        // In production: send result.audioResponse to LiveKit audio track

        log.success("✅ AI voice interaction completed\n");
    } catch (error: any) {
        log.error(`OpenAI processing failed: ${error.message}`);
    }
}

/**
 * Example 5: Complete phone call workflow with escalation
 */
export async function completeCallWorkflow(phoneNumber: string) {
    log.info("=".repeat(60));
    log.info("Example 5: Complete Call Workflow");
    log.info("=".repeat(60));

    const callId = `call_${Date.now()}`;

    // 1. Answer incoming call
    await telephonyService.handleIncomingCall(phoneNumber, callId);
    await voiceAgent.handlePhoneCall(phoneNumber, callId);

    // 2. Customer asks a known question
    await voiceAgent.processVoiceInput(callId, "What are your hours?");
    await new Promise(resolve => setTimeout(resolve, 1500));

    // 3. Customer asks unknown question (triggers escalation)
    await voiceAgent.processVoiceInput(callId, "Do you offer eyebrow microblading?");
    await new Promise(resolve => setTimeout(resolve, 1500));

    // 4. Simulate supervisor response
    const escalations = escalationManager.getPendingEscalations();
    if (escalations.length > 0 && escalations[0]) {
        const escalationId = escalations[0].id;

        setTimeout(async () => {
            // Supervisor provides answer
            await escalationManager.handleSupervisorResponse(
                escalationId,
                "supervisor_1",
                "Yes! We offer eyebrow microblading. It's $300 and includes a consultation and touch-up session."
            );

            // Relay answer back to customer on the call
            await voiceAgent.relaySupervisorResponse(
                callId,
                "Yes, we offer eyebrow microblading for $300, which includes a consultation and touch-up session."
            );
        }, 3000);
    }

    // 5. Wait for supervisor response
    await new Promise(resolve => setTimeout(resolve, 5000));

    // 6. Customer thanks and ends call
    await voiceAgent.processVoiceInput(callId, "Great, thank you!");
    await voiceAgent.endCall(callId);

    // 7. Show statistics
    log.info("\n📊 Call Workflow Statistics:");
    const callStats = telephonyService.getCallStats();
    const voiceStats = voiceAgent.getStats();

    console.log("Telephony:", JSON.stringify(callStats, null, 2));
    console.log("Voice AI:", JSON.stringify(voiceStats, null, 2));

    log.success("✅ Complete workflow finished\n");
}

/**
 * Example 6: Interactive Voice Response (IVR) menu
 */
export async function handleIVRMenu(callId: string) {
    log.info("=".repeat(60));
    log.info("Example 6: IVR Menu System");
    log.info("=".repeat(60));

    const call = telephonyService.getCall(callId);
    if (!call) return;

    // Play IVR menu
    log.info("🔊 Playing IVR menu:");
    log.info("Press 1 for hours and location");
    log.info("Press 2 for services and pricing");
    log.info("Press 3 to speak with a representative");

    // Simulate customer pressing 2
    await telephonyService.sendDTMF(callId, "2");

    log.info("Customer selected: Services and Pricing");
    await voiceAgent.processVoiceInput(callId, "What services do you offer?");

    log.success("✅ IVR interaction completed\n");
}

// Example runner
export async function runTelephonyExamples() {
    log.info("\n🎬 Running Telephony Integration Examples...\n");

    try {
        // Run examples
        await handleIncomingCall("+1234567890");
        await new Promise(resolve => setTimeout(resolve, 1000));

        await makeFollowUpCall("+1234567890", "Hi! This is a follow-up about your appointment.");
        await new Promise(resolve => setTimeout(resolve, 1000));

        await completeCallWorkflow("+1234567891");

        log.success("\n✨ All telephony examples completed!\n");
    } catch (error: any) {
        log.error(`Example failed: ${error.message}`);
    }
}

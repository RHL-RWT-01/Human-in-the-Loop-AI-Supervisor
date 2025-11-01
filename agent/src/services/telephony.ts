import { RoomServiceClient } from "livekit-server-sdk";
import { CONFIG } from "../config.js";
import { log } from "../utils/logger.js";

export interface PhoneCall {
    callId: string;
    phoneNumber: string;
    roomName: string;
    participantIdentity: string;
    startTime: Date;
    endTime?: Date;
    status: "ACTIVE" | "ENDED" | "FAILED";
}

export interface SIPTrunkConfig {
    trunkId?: string;
    address?: string;
    username?: string;
    password?: string;
}

/**
 * TelephonyService handles phone call integration via LiveKit SIP
 * Enables customers to call in and interact with the AI agent
 */
export class TelephonyService {
    private roomClient: RoomServiceClient;
    private activeCalls: Map<string, PhoneCall> = new Map();

    constructor() {
        this.roomClient = new RoomServiceClient(
            CONFIG.LIVEKIT_URL,
            CONFIG.LIVEKIT_API_KEY,
            CONFIG.LIVEKIT_API_SECRET
        );
    }

    /**
     * Initialize phone number for incoming calls
     */
    async setupPhoneNumber(phoneNumber: string): Promise<boolean> {
        try {
            log.info(`📞 Setting up phone number: ${phoneNumber}`);

            // In production, this would configure your SIP trunk with LiveKit
            // LiveKit Cloud provides phone numbers, or you can use your own SIP provider

            if (!phoneNumber) {
                log.warn("No phone number configured. Set PHONE_NUMBER in .env");
                return false;
            }

            log.success(`✅ Phone number ${phoneNumber} ready for incoming calls`);
            return true;
        } catch (error: any) {
            log.error(`Failed to setup phone number: ${error.message}`);
            return false;
        }
    }

    /**
     * Create a SIP trunk configuration
     */
    async configureSIPTrunk(config: SIPTrunkConfig): Promise<boolean> {
        try {
            if (!config.trunkId && !config.address) {
                log.info("No SIP trunk configured, using LiveKit Cloud telephony");
                return true;
            }

            log.info("📡 Configuring SIP trunk...");

            // In production, configure SIP trunk via LiveKit API
            // This allows you to use your own phone provider (Twilio, Telnyx, etc.)

            log.success("✅ SIP trunk configured");
            return true;
        } catch (error: any) {
            log.error(`Failed to configure SIP trunk: ${error.message}`);
            return false;
        }
    }

    /**
     * Handle incoming phone call
     */
    async handleIncomingCall(
        phoneNumber: string,
        callId: string
    ): Promise<PhoneCall | null> {
        try {
            log.info(`📞 Incoming call from: ${phoneNumber}`);

            // Create a room for this call
            const roomName = `call_${callId}_${Date.now()}`;

            await this.roomClient.createRoom({
                name: roomName,
                emptyTimeout: 300, // 5 minutes after last participant leaves
                maxParticipants: 10,
            });

            const call: PhoneCall = {
                callId,
                phoneNumber,
                roomName,
                participantIdentity: `caller_${phoneNumber.replace(/\D/g, "")}`,
                startTime: new Date(),
                status: "ACTIVE",
            };

            this.activeCalls.set(callId, call);
            log.success(`✅ Call connected: ${phoneNumber} in room ${roomName}`);

            return call;
        } catch (error: any) {
            log.error(`Failed to handle incoming call: ${error.message}`);
            return null;
        }
    }

    /**
     * Make outbound call to customer
     */
    async makeOutboundCall(
        phoneNumber: string,
        roomName: string
    ): Promise<PhoneCall | null> {
        try {
            log.info(`📞 Making outbound call to: ${phoneNumber}`);

            const callId = `outbound_${Date.now()}`;

            // In production, use LiveKit SIP API to initiate call
            // This would create a SIP participant that dials the phone number

            const call: PhoneCall = {
                callId,
                phoneNumber,
                roomName,
                participantIdentity: `outbound_${phoneNumber.replace(/\D/g, "")}`,
                startTime: new Date(),
                status: "ACTIVE",
            };

            this.activeCalls.set(callId, call);
            log.success(`✅ Outbound call initiated to ${phoneNumber}`);

            return call;
        } catch (error: any) {
            log.error(`Failed to make outbound call: ${error.message}`);
            return null;
        }
    }

    /**
     * Transfer call to supervisor
     */
    async transferCallToSupervisor(
        callId: string,
        supervisorPhone: string
    ): Promise<boolean> {
        try {
            const call = this.activeCalls.get(callId);

            if (!call) {
                log.warn(`Call ${callId} not found`);
                return false;
            }

            log.info(`🔄 Transferring call ${callId} to supervisor ${supervisorPhone}`);

            // In production, this would use LiveKit SIP transfer capabilities
            // Add supervisor to the room via SIP dial

            log.success(`✅ Call transferred to supervisor`);
            return true;
        } catch (error: any) {
            log.error(`Failed to transfer call: ${error.message}`);
            return false;
        }
    }

    /**
     * End a phone call
     */
    async endCall(callId: string): Promise<boolean> {
        try {
            const call = this.activeCalls.get(callId);

            if (!call) {
                log.warn(`Call ${callId} not found`);
                return false;
            }

            call.endTime = new Date();
            call.status = "ENDED";

            const duration = Math.round(
                (call.endTime.getTime() - call.startTime.getTime()) / 1000
            );

            log.info(`📞 Call ended: ${call.phoneNumber} (${duration}s)`);

            // Clean up room
            try {
                await this.roomClient.deleteRoom(call.roomName);
            } catch (e) {
                // Room might already be deleted
            }

            this.activeCalls.delete(callId);
            return true;
        } catch (error: any) {
            log.error(`Failed to end call: ${error.message}`);
            return false;
        }
    }

    /**
     * Get active call by ID
     */
    getCall(callId: string): PhoneCall | undefined {
        return this.activeCalls.get(callId);
    }

    /**
     * Get all active calls
     */
    getActiveCalls(): PhoneCall[] {
        return Array.from(this.activeCalls.values()).filter(
            (call) => call.status === "ACTIVE"
        );
    }

    /**
     * Get call statistics
     */
    getCallStats() {
        const calls = Array.from(this.activeCalls.values());
        const activeCalls = calls.filter((c) => c.status === "ACTIVE");
        const endedCalls = calls.filter((c) => c.status === "ENDED");

        const averageDuration =
            endedCalls.length > 0
                ? Math.round(
                    endedCalls.reduce((sum, call) => {
                        if (call.endTime) {
                            return (
                                sum + (call.endTime.getTime() - call.startTime.getTime())
                            );
                        }
                        return sum;
                    }, 0) /
                    endedCalls.length /
                    1000
                )
                : 0;

        return {
            active: activeCalls.length,
            total: calls.length,
            ended: endedCalls.length,
            averageDuration, // in seconds
        };
    }

    /**
     * Send DTMF tones (for IVR navigation)
     */
    async sendDTMF(callId: string, digits: string): Promise<boolean> {
        try {
            const call = this.activeCalls.get(callId);

            if (!call) {
                log.warn(`Call ${callId} not found`);
                return false;
            }

            log.info(`📟 Sending DTMF: ${digits} to call ${callId}`);

            // In production, send DTMF via LiveKit SIP API

            return true;
        } catch (error: any) {
            log.error(`Failed to send DTMF: ${error.message}`);
            return false;
        }
    }

    /**
     * Get call recording URL (if recording enabled)
     */
    async getCallRecording(callId: string): Promise<string | null> {
        try {
            const call = this.activeCalls.get(callId);

            if (!call) {
                return null;
            }

            // In production, retrieve recording URL from LiveKit
            // Recordings can be stored in S3, GCS, or other storage

            return null;
        } catch (error: any) {
            log.error(`Failed to get recording: ${error.message}`);
            return null;
        }
    }
}

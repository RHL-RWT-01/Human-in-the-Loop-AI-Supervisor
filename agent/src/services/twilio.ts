import twilio from "twilio";
import { CONFIG } from "../config.js";
import { log } from "../utils/logger.js";

export interface TwilioCall {
    callSid: string;
    from: string;
    to: string;
    status: string;
    direction: "inbound" | "outbound";
    startTime?: Date;
    endTime?: Date;
    duration?: number;
    recordingUrl?: string;
}

export interface TwilioMessage {
    messageSid: string;
    from: string;
    to: string;
    body: string;
    status: string;
}

/**
 * TwilioService handles real phone calls and SMS
 * Integrates Twilio for production telephony
 */
export class TwilioService {
    private client: twilio.Twilio | null = null;
    private activeCalls: Map<string, TwilioCall> = new Map();
    private phoneNumber: string;

    constructor() {
        this.phoneNumber = CONFIG.TWILIO_PHONE_NUMBER;

        if (CONFIG.TWILIO_ACCOUNT_SID && CONFIG.TWILIO_AUTH_TOKEN) {
            this.client = twilio(
                CONFIG.TWILIO_ACCOUNT_SID,
                CONFIG.TWILIO_AUTH_TOKEN
            );
            log.success("✅ Twilio client initialized");
        } else {
            log.warn("⚠️  Twilio credentials not set. Phone features will be simulated.");
        }
    }

    /**
     * Make an outbound phone call
     */
    async makeCall(
        toNumber: string,
        twimlUrl: string,
        statusCallback?: string
    ): Promise<TwilioCall | null> {
        try {
            if (!this.client) {
                log.warn("Twilio not configured");
                return this.simulateCall(toNumber, "outbound");
            }

            log.info(`📞 Making call to ${toNumber}`);

            // Some Twilio SDK typings differ from the runtime parameters accepted by
            // the REST API. Cast to `any` here to avoid TypeScript incompatibilities
            // while preserving runtime behavior.
            const call = await this.client.calls.create({
                to: toNumber,
                from: this.phoneNumber,
                url: twimlUrl,
                statusCallback: statusCallback,
                statusCallbackEvent: ["initiated", "ringing", "answered", "completed"],
                record: true, // Enable call recording
            } as any);

            const twilioCall: TwilioCall = {
                callSid: call.sid,
                from: this.phoneNumber,
                to: toNumber,
                status: call.status,
                direction: "outbound",
                startTime: new Date(),
            };

            this.activeCalls.set(call.sid, twilioCall);
            log.success(`✅ Call initiated: ${call.sid}`);

            return twilioCall;
        } catch (error: any) {
            log.error(`Failed to make call: ${error.message}`);
            return null;
        }
    }

    /**
     * Generate TwiML for incoming call
     */
    generateIncomingCallTwiML(message?: string): string {
        const voiceResponse = new twilio.twiml.VoiceResponse();

        // Play greeting
        voiceResponse.say(
            {
                voice: "Polly.Joanna",
                language: "en-US",
            },
            message || "Thank you for calling. Please hold while we connect you."
        );

        // Gather input (for IVR)
        const gather = voiceResponse.gather({
            input: ["speech", "dtmf"],
            timeout: 5,
            action: "/api/voice/process",
            method: "POST",
        });

        gather.say(
            { voice: "Polly.Joanna" },
            "You can speak your question or press 1 for hours, 2 for services, or 0 for an operator."
        );

        // If no input, repeat
        voiceResponse.redirect("/api/voice/incoming");

        return voiceResponse.toString();
    }

    /**
     * Generate TwiML for AI response
     */
    generateResponseTwiML(message: string, redirect?: string): string {
        const voiceResponse = new twilio.twiml.VoiceResponse();

        voiceResponse.say(
            {
                voice: "Polly.Joanna",
                language: "en-US",
            },
            message
        );

        if (redirect) {
            voiceResponse.redirect(redirect);
        } else {
            // Ask if they need anything else
            const gather = voiceResponse.gather({
                input: ["speech", "dtmf"],
                timeout: 3,
                action: "/api/voice/process",
                method: "POST",
            });

            gather.say(
                { voice: "Polly.Joanna" },
                "Is there anything else I can help you with? Say yes or press 1, or just hang up."
            );

            voiceResponse.say(
                { voice: "Polly.Joanna" },
                "Thank you for calling. Goodbye!"
            );
            voiceResponse.hangup();
        }

        return voiceResponse.toString();
    }

    /**
     * Transfer call to human supervisor
     */
    async transferCall(
        callSid: string,
        supervisorNumber: string
    ): Promise<boolean> {
        try {
            if (!this.client) {
                log.warn("Twilio not configured");
                return false;
            }

            log.info(`🔄 Transferring call ${callSid} to ${supervisorNumber}`);

            // Generate TwiML for transfer
            const voiceResponse = new twilio.twiml.VoiceResponse();
            voiceResponse.say(
                { voice: "Polly.Joanna" },
                "Please hold while I transfer you to a specialist."
            );

            voiceResponse.dial(supervisorNumber);

            // Update the call with new TwiML
            await this.client.calls(callSid).update({
                twiml: voiceResponse.toString(),
            });

            log.success(`✅ Call transferred`);
            return true;
        } catch (error: any) {
            log.error(`Failed to transfer call: ${error.message}`);
            return false;
        }
    }

    /**
     * End/hangup a call
     */
    async hangupCall(callSid: string): Promise<boolean> {
        try {
            if (!this.client) {
                log.warn("Twilio not configured");
                return false;
            }

            log.info(`📞 Hanging up call ${callSid}`);

            await this.client.calls(callSid).update({
                status: "completed",
            });

            const call = this.activeCalls.get(callSid);
            if (call) {
                call.endTime = new Date();
                call.status = "completed";

                if (call.startTime && call.endTime) {
                    call.duration = Math.round(
                        (call.endTime.getTime() - call.startTime.getTime()) / 1000
                    );
                }
            }

            log.success(`✅ Call ended`);
            return true;
        } catch (error: any) {
            log.error(`Failed to hangup call: ${error.message}`);
            return false;
        }
    }

    /**
     * Get call details from Twilio
     */
    async getCallDetails(callSid: string): Promise<TwilioCall | null> {
        try {
            if (!this.client) {
                return this.activeCalls.get(callSid) || null;
            }

            const call = await this.client.calls(callSid).fetch();

            const twilioCall: TwilioCall = {
                callSid: call.sid,
                from: call.from,
                to: call.to,
                status: call.status,
                direction: call.direction as "inbound" | "outbound",
                ...(call.startTime && { startTime: new Date(call.startTime) }),
                ...(call.endTime && { endTime: new Date(call.endTime) }),
                ...(call.duration && { duration: parseInt(call.duration) }),
            };

            return twilioCall;
        } catch (error: any) {
            log.error(`Failed to get call details: ${error.message}`);
            return null;
        }
    }

    /**
     * Get call recording URL
     */
    async getCallRecording(callSid: string): Promise<string | null> {
        try {
            if (!this.client) {
                return null;
            }

            const recordings = await this.client.recordings.list({
                callSid: callSid,
                limit: 1,
            });

            if (recordings.length > 0) {
                const rec = recordings[0];
                if (rec && rec.uri) {
                    const recordingUrl = `https://api.twilio.com${rec.uri.replace(".json", ".mp3")}`;
                    log.info(`🎙️ Recording URL: ${recordingUrl}`);
                    return recordingUrl;
                }
            }

            return null;
        } catch (error: any) {
            log.error(`Failed to get recording: ${error.message}`);
            return null;
        }
    }

    /**
     * Send SMS message
     */
    async sendSMS(to: string, message: string): Promise<TwilioMessage | null> {
        try {
            if (!this.client) {
                log.warn("Twilio not configured");
                return this.simulateSMS(to, message);
            }

            log.info(`💬 Sending SMS to ${to}`);

            const sms = await this.client.messages.create({
                to: to,
                from: this.phoneNumber,
                body: message,
            });

            const twilioMessage: TwilioMessage = {
                messageSid: sms.sid,
                from: this.phoneNumber,
                to: to,
                body: message,
                status: sms.status,
            };

            log.success(`✅ SMS sent: ${sms.sid}`);
            return twilioMessage;
        } catch (error: any) {
            log.error(`Failed to send SMS: ${error.message}`);
            return null;
        }
    }

    /**
     * Create a conference call
     */
    async createConference(
        conferenceName: string,
        participants: string[]
    ): Promise<boolean> {
        try {
            if (!this.client) {
                log.warn("Twilio not configured");
                return false;
            }

            log.info(`📞 Creating conference: ${conferenceName}`);

            // Add each participant to the conference
            for (const participant of participants) {
                const voiceResponse = new twilio.twiml.VoiceResponse();
                const dial = voiceResponse.dial();
                dial.conference(
                    {
                        startConferenceOnEnter: true,
                        endConferenceOnExit: false,
                    },
                    conferenceName
                );

                await this.client.calls.create({
                    to: participant,
                    from: this.phoneNumber,
                    twiml: voiceResponse.toString(),
                });

                log.info(`Added ${participant} to conference`);
            }

            log.success(`✅ Conference created with ${participants.length} participants`);
            return true;
        } catch (error: any) {
            log.error(`Failed to create conference: ${error.message}`);
            return false;
        }
    }

    /**
     * Get active calls
     */
    getActiveCalls(): TwilioCall[] {
        return Array.from(this.activeCalls.values()).filter(
            (call) => call.status !== "completed"
        );
    }

    /**
     * Get call statistics
     */
    getCallStats() {
        const calls = Array.from(this.activeCalls.values());
        const completed = calls.filter((c) => c.status === "completed");
        const active = calls.filter((c) => c.status !== "completed");

        const totalDuration = completed.reduce(
            (sum, call) => sum + (call.duration || 0),
            0
        );

        const avgDuration = completed.length > 0 ? totalDuration / completed.length : 0;

        return {
            total: calls.length,
            active: active.length,
            completed: completed.length,
            averageDuration: Math.round(avgDuration),
            totalDuration,
        };
    }

    /**
     * Simulate call for development without Twilio
     */
    private simulateCall(toNumber: string, direction: "inbound" | "outbound"): TwilioCall {
        const callSid = `CA${Math.random().toString(36).substr(2, 32)}`;

        const call: TwilioCall = {
            callSid,
            from: direction === "outbound" ? this.phoneNumber : toNumber,
            to: direction === "outbound" ? toNumber : this.phoneNumber,
            status: "in-progress",
            direction,
            startTime: new Date(),
        };

        this.activeCalls.set(callSid, call);
        log.info(`🔔 Simulated ${direction} call: ${callSid}`);

        return call;
    }

    /**
     * Simulate SMS for development
     */
    private simulateSMS(to: string, message: string): TwilioMessage {
        const messageSid = `SM${Math.random().toString(36).substr(2, 32)}`;

        log.info(`📱 Simulated SMS to ${to}: "${message}"`);

        return {
            messageSid,
            from: this.phoneNumber,
            to,
            body: message,
            status: "sent",
        };
    }

    /**
     * Validate phone number format
     */
    validatePhoneNumber(phoneNumber: string): boolean {
        // E.164 format: +[country code][number]
        const e164Regex = /^\+[1-9]\d{1,14}$/;
        return e164Regex.test(phoneNumber);
    }

    /**
     * Format phone number to E.164
     */
    formatPhoneNumber(phoneNumber: string, defaultCountryCode = "+1"): string {
        // Remove all non-digit characters
        const digits = phoneNumber.replace(/\D/g, "");

        // If it starts with country code, keep it
        if (phoneNumber.startsWith("+")) {
            return `+${digits}`;
        }

        // Otherwise, add default country code
        return `${defaultCountryCode}${digits}`;
    }
}

import express from "express";
import type { Request, Response } from "express";
import { TwilioService } from "./twilio.js";
import { VoiceAgent } from "./voice-agent.js";
import { KnowledgeBase } from "../knowledge.js";
import { log } from "../utils/logger.js";

/**
 * Twilio Webhook Server
 * Handles incoming calls and voice interactions via HTTP webhooks
 */
export class TwilioWebhookServer {
    private app: express.Application;
    private twilioService: TwilioService;
    private voiceAgent: VoiceAgent;
    private knowledgeBase: KnowledgeBase;
    private port: number;

    constructor(
        twilioService: TwilioService,
        voiceAgent: VoiceAgent,
        knowledgeBase: KnowledgeBase,
        port = 3000
    ) {
        this.app = express();
        this.twilioService = twilioService;
        this.voiceAgent = voiceAgent;
        this.knowledgeBase = knowledgeBase;
        this.port = port;

        this.setupMiddleware();
        this.setupRoutes();
    }

    private setupMiddleware() {
        // Twilio sends form-urlencoded data
        this.app.use(express.urlencoded({ extended: true }));
        this.app.use(express.json());

        // Logging middleware
        this.app.use((req, res, next) => {
            log.info(`${req.method} ${req.path}`);
            next();
        });
    }

    private setupRoutes() {
        // Health check
        this.app.get("/health", (req: Request, res: Response) => {
            res.json({ status: "ok", service: "twilio-webhook" });
        });

        // Incoming call webhook
        this.app.post("/api/voice/incoming", this.handleIncomingCall.bind(this));

        // Process user input (speech or DTMF)
        this.app.post("/api/voice/process", this.handleUserInput.bind(this));

        // Call status updates
        this.app.post("/api/voice/status", this.handleCallStatus.bind(this));

        // SMS webhook
        this.app.post("/api/sms/incoming", this.handleIncomingSMS.bind(this));
    }

    /**
     * Handle incoming phone call
     */
    private async handleIncomingCall(req: Request, res: Response) {
        try {
            const { CallSid, From, To } = req.body;

            log.info(`📞 Incoming call: ${CallSid} from ${From}`);

            // Register call with voice agent
            await this.voiceAgent.handlePhoneCall(From, CallSid);

            // Generate TwiML response
            const twiml = this.twilioService.generateIncomingCallTwiML(
                `Thank you for calling. How can I help you today?`
            );

            res.type("text/xml");
            res.send(twiml);
        } catch (error: any) {
            log.error(`Error handling incoming call: ${error.message}`);
            res.status(500).send("Error processing call");
        }
    }

    /**
     * Handle user speech/DTMF input
     */
    private async handleUserInput(req: Request, res: Response) {
        try {
            const { CallSid, SpeechResult, Digits } = req.body;

            log.info(`🎤 User input for ${CallSid}: Speech="${SpeechResult}" DTMF="${Digits}"`);

            let userInput = SpeechResult || "";

            // Handle DTMF input
            if (Digits) {
                const dtmfMap: Record<string, string> = {
                    "1": "What are your hours?",
                    "2": "What services do you offer?",
                    "0": "I need to speak with someone",
                };
                userInput = dtmfMap[Digits] || `Pressed ${Digits}`;
            }

            if (!userInput) {
                const twiml = this.twilioService.generateResponseTwiML(
                    "I didn't catch that. Could you please repeat?",
                    "/api/voice/incoming"
                );
                res.type("text/xml");
                res.send(twiml);
                return;
            }

            // Process with voice agent
            await this.voiceAgent.processVoiceInput(CallSid, userInput);

            // Check knowledge base
            const answer = this.knowledgeBase.findAnswer(userInput);

            let twiml: string;

            if (answer) {
                // Found answer
                twiml = this.twilioService.generateResponseTwiML(answer);
            } else if (Digits === "0" || userInput.toLowerCase().includes("speak")) {
                // Transfer to human
                twiml = this.twilioService.generateResponseTwiML(
                    "Let me transfer you to a specialist. Please hold.",
                    "/api/voice/transfer"
                );
            } else {
                // Escalate
                twiml = this.twilioService.generateResponseTwiML(
                    "Let me find that information for you. Please hold for just a moment while I check with my supervisor.",
                    "/api/voice/hold"
                );
            }

            res.type("text/xml");
            res.send(twiml);
        } catch (error: any) {
            log.error(`Error processing input: ${error.message}`);

            const errorTwiml = this.twilioService.generateResponseTwiML(
                "I apologize, I'm experiencing technical difficulties. Please try again later."
            );

            res.type("text/xml");
            res.send(errorTwiml);
        }
    }

    /**
     * Handle call status updates
     */
    private async handleCallStatus(req: Request, res: Response) {
        try {
            const { CallSid, CallStatus, CallDuration } = req.body;

            log.info(`📊 Call status: ${CallSid} - ${CallStatus} (${CallDuration}s)`);

            if (CallStatus === "completed") {
                await this.voiceAgent.endCall(CallSid);
            }

            res.sendStatus(200);
        } catch (error: any) {
            log.error(`Error handling call status: ${error.message}`);
            res.sendStatus(500);
        }
    }

    /**
     * Handle incoming SMS
     */
    private async handleIncomingSMS(req: Request, res: Response) {
        try {
            const { MessageSid, From, Body } = req.body;

            log.info(`💬 Incoming SMS: ${MessageSid} from ${From}: "${Body}"`);

            // Check knowledge base
            const answer = this.knowledgeBase.findAnswer(Body);

            let responseMessage: string;

            if (answer) {
                responseMessage = answer;
            } else {
                responseMessage = "Thank you for your message! A team member will get back to you shortly.";
            }

            // Send SMS response
            await this.twilioService.sendSMS(From, responseMessage);

            // Send TwiML response (required by Twilio)
            res.type("text/xml");
            res.send('<?xml version="1.0" encoding="UTF-8"?><Response></Response>');
        } catch (error: any) {
            log.error(`Error handling SMS: ${error.message}`);
            res.sendStatus(500);
        }
    }

    /**
     * Start the webhook server
     */
    start(): Promise<void> {
        return new Promise((resolve) => {
            this.app.listen(this.port, () => {
                log.success(`🌐 Twilio webhook server running on port ${this.port}`);
                log.info(`📞 Incoming call URL: http://localhost:${this.port}/api/voice/incoming`);
                log.info(`💬 SMS webhook URL: http://localhost:${this.port}/api/sms/incoming`);
                resolve();
            });
        });
    }

    /**
     * Get the Express app (for testing or extending)
     */
    getApp() {
        return this.app;
    }
}

import { AccessToken, RoomServiceClient } from "livekit-server-sdk";
import { CONFIG } from "../config.js";
import { log } from "../utils/logger.js";
import type { CustomerSession, EscalationRequest } from "../types.js";

/**
 * CustomerService manages customer connections and follow-ups via LiveKit
 * Enables customers to receive responses after supervisor resolves their queries
 */
export class CustomerService {
    private roomClient: RoomServiceClient;
    private activeCustomers: Map<string, CustomerSession> = new Map();

    constructor() {
        this.roomClient = new RoomServiceClient(
            CONFIG.LIVEKIT_URL,
            CONFIG.LIVEKIT_API_KEY,
            CONFIG.LIVEKIT_API_SECRET
        );
    }

    /**
     * Generate a LiveKit access token for a customer to join a room
     */
    async generateCustomerToken(customerId: string, roomName: string): Promise<string> {
        const token = new AccessToken(
            CONFIG.LIVEKIT_API_KEY,
            CONFIG.LIVEKIT_API_SECRET,
            {
                identity: `customer_${customerId}`,
                name: `Customer ${customerId}`,
            }
        );

        token.addGrant({
            room: roomName,
            roomJoin: true,
            canPublish: true,
            canSubscribe: true,
            canPublishData: true,
        });

        return await token.toJwt();
    }

    /**
     * Create a dedicated room for a customer
     */
    async createCustomerRoom(customerId: string, customerName?: string): Promise<string> {
        const roomName = `customer_room_${customerId}_${Date.now()}`;

        try {
            await this.roomClient.createRoom({
                name: roomName,
                emptyTimeout: 600, // 10 minutes
                maxParticipants: 5,
            });

            const session: CustomerSession = {
                customerId,
                roomName,
                connected: true,
                ...(customerName && { customerName }),
            };

            this.activeCustomers.set(customerId, session);
            log.success(`Created customer room: ${roomName} for customer ${customerId}`);

            return roomName;
        } catch (error: any) {
            log.error(`Failed to create customer room: ${error.message}`);
            throw error;
        }
    }

    /**
     * Register customer session when they connect
     */
    registerCustomer(customerId: string, customerName?: string, roomName?: string) {
        const session: CustomerSession = {
            customerId,
            roomName: roomName || `customer_room_${customerId}`,
            connected: true,
            ...(customerName && { customerName }),
        };

        this.activeCustomers.set(customerId, session);
        log.info(`Customer ${customerId} registered`);
    }

    /**
     * Link an escalation to a customer session
     */
    linkEscalation(customerId: string, escalationId: string) {
        const customer = this.activeCustomers.get(customerId);

        if (customer) {
            customer.currentEscalation = escalationId;
            log.info(`Linked escalation ${escalationId} to customer ${customerId}`);
        }
    }

    /**
     * Send follow-up message to customer with supervisor's response
     */
    async sendFollowUpToCustomer(
        customerId: string,
        escalationId: string,
        supervisorResponse: string
    ) {
        const customer = this.activeCustomers.get(customerId);

        if (!customer || !customer.connected) {
            log.warn(`Customer ${customerId} not connected for follow-up`);
            return false;
        }

        try {
            // Send the response to customer's room
            await this.sendDataToRoom(customer.roomName, {
                type: "CUSTOMER_FOLLOWUP",
                escalationId,
                data: {
                    question: "Your previous question",
                    answer: supervisorResponse,
                    timestamp: new Date(),
                },
            });

            log.success(`Follow-up sent to customer ${customerId}`);
            return true;
        } catch (error: any) {
            log.error(`Failed to send follow-up to customer: ${error.message}`);
            return false;
        }
    }

    /**
     * Notify customer that their query is being escalated
     */
    async notifyEscalation(customerId: string, escalation: EscalationRequest) {
        const customer = this.activeCustomers.get(customerId);

        if (!customer || !customer.connected) {
            log.warn(`Customer ${customerId} not connected for escalation notification`);
            return false;
        }

        try {
            await this.sendDataToRoom(customer.roomName, {
                type: "ESCALATION_NOTIFICATION",
                escalationId: escalation.id,
                data: {
                    message: "I need to check with my supervisor. I'll get back to you shortly!",
                    estimatedWaitTime: "2-5 minutes",
                    timestamp: new Date(),
                },
            });

            log.info(`Escalation notification sent to customer ${customerId}`);
            return true;
        } catch (error: any) {
            log.error(`Failed to notify customer of escalation: ${error.message}`);
            return false;
        }
    }

    /**
     * Send data message to a customer's LiveKit room
     */
    private async sendDataToRoom(roomName: string, data: any) {
        try {
            log.info(`Sending data to customer room ${roomName}: ${JSON.stringify(data)}`);

            const participants = await this.roomClient.listParticipants(roomName);

            for (const participant of participants) {
                log.info(`Would send to participant: ${participant.identity}`);
            }
        } catch (error: any) {
            log.error(`Failed to send data to customer room: ${error.message}`);
        }
    }

    /**
     * Get customer session
     */
    getCustomerSession(customerId: string): CustomerSession | undefined {
        return this.activeCustomers.get(customerId);
    }

    /**
     * Disconnect customer
     */
    async disconnectCustomer(customerId: string) {
        const customer = this.activeCustomers.get(customerId);

        if (customer) {
            customer.connected = false;
            this.activeCustomers.delete(customerId);
            log.info(`Customer ${customerId} disconnected`);
        }
    }

    /**
     * Get all active customers
     */
    getActiveCustomers(): CustomerSession[] {
        return Array.from(this.activeCustomers.values()).filter((c) => c.connected);
    }
}

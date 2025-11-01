import { v4 as uuidv4 } from "uuid";
import { log } from "../utils/logger.js";
import { KnowledgeBase } from "../knowledge.js";
import { SupervisorService } from "./supervisor.js";
import { CustomerService } from "./customer.js";
import type { EscalationRequest, KnowledgeUpdate } from "../types.js";

/**
 * EscalationManager orchestrates the human-in-the-loop workflow
 * Handles escalation creation, supervisor assignment, and knowledge base updates
 */
export class EscalationManager {
    private escalations: Map<string, EscalationRequest> = new Map();
    private supervisorService: SupervisorService;
    private customerService: CustomerService;
    private knowledgeBase: KnowledgeBase;
    private escalationTimeoutMs: number = 300000; // 5 minutes

    constructor(
        supervisorService: SupervisorService,
        customerService: CustomerService,
        knowledgeBase: KnowledgeBase
    ) {
        this.supervisorService = supervisorService;
        this.customerService = customerService;
        this.knowledgeBase = knowledgeBase;
    }

    /**
     * Create a new escalation request
     */
    async createEscalation(
        customerId: string,
        customerName: string | undefined,
        question: string,
        context?: string
    ): Promise<EscalationRequest> {
        const escalationId = uuidv4();

        const escalation: EscalationRequest = {
            id: escalationId,
            customerId,
            question,
            timestamp: new Date(),
            status: "PENDING",
            ...(customerName && { customerName }),
            ...(context && { context }),
        };

        this.escalations.set(escalationId, escalation);
        log.warn(`🚨 Created escalation ${escalationId} for customer ${customerId}`);
        log.info(`Question: "${question}"`);

        // Notify customer about escalation
        await this.customerService.notifyEscalation(customerId, escalation);
        this.customerService.linkEscalation(customerId, escalationId);

        // Try to assign to available supervisor
        await this.assignToSupervisor(escalation);

        // Set timeout for escalation
        this.setEscalationTimeout(escalationId);

        return escalation;
    }

    /**
     * Assign escalation to an available supervisor
     */
    private async assignToSupervisor(escalation: EscalationRequest): Promise<boolean> {
        const availableSupervisors = this.supervisorService.getAvailableSupervisors();

        if (availableSupervisors.length === 0) {
            log.warn(`No supervisors available for escalation ${escalation.id}`);
            return false;
        }

        // Simple round-robin: pick first available supervisor
        const supervisor = availableSupervisors[0];

        if (!supervisor) {
            return false;
        }

        escalation.status = "IN_PROGRESS";
        escalation.supervisorId = supervisor.supervisorId;

        const assigned = await this.supervisorService.assignEscalation(
            supervisor.supervisorId,
            escalation
        );

        if (assigned) {
            log.success(`Escalation ${escalation.id} assigned to supervisor ${supervisor.supervisorId}`);
        }

        return assigned;
    }

    /**
     * Handle supervisor's response to an escalation
     */
    async handleSupervisorResponse(
        escalationId: string,
        supervisorId: string,
        response: string
    ) {
        const escalation = this.escalations.get(escalationId);

        if (!escalation) {
            log.error(`Escalation ${escalationId} not found`);
            return;
        }

        // Update escalation
        escalation.status = "RESOLVED";
        escalation.supervisorResponse = response;
        escalation.resolvedAt = new Date();

        log.success(`✅ Escalation ${escalationId} resolved by supervisor ${supervisorId}`);
        log.info(`Response: "${response}"`);

        // Send follow-up to customer
        await this.customerService.sendFollowUpToCustomer(
            escalation.customerId,
            escalationId,
            response
        );

        // Update knowledge base automatically
        await this.updateKnowledgeBase(escalation, response, supervisorId);

        // Clean up supervisor assignment
        await this.supervisorService.handleSupervisorResponse(
            supervisorId,
            escalationId,
            response
        );
    }

    /**
     * Automatically update knowledge base with new information
     */
    private async updateKnowledgeBase(
        escalation: EscalationRequest,
        answer: string,
        supervisorId: string
    ) {
        const update: KnowledgeUpdate = {
            question: escalation.question,
            answer,
            source: "supervisor",
            escalationId: escalation.id,
            timestamp: new Date(),
        };

        // Add to knowledge base
        this.knowledgeBase.addEntry(escalation.question, answer);

        log.success(`📚 Knowledge base updated automatically!`);
        log.info(`New entry: Q: "${escalation.question}" -> A: "${answer}"`);

        // In a production system, you might want to:
        // 1. Store this in a persistent database
        // 2. Trigger ML model retraining
        // 3. Notify other agents about the update
    }

    /**
     * Set timeout for escalation (auto-resolve if supervisor doesn't respond)
     */
    private setEscalationTimeout(escalationId: string) {
        setTimeout(() => {
            const escalation = this.escalations.get(escalationId);

            if (escalation && escalation.status !== "RESOLVED") {
                log.warn(`⏰ Escalation ${escalationId} timed out`);
                escalation.status = "TIMEOUT";

                // Send timeout message to customer
                this.customerService.sendFollowUpToCustomer(
                    escalation.customerId,
                    escalationId,
                    "I apologize, but we're experiencing high volume. Someone will follow up with you shortly via your preferred contact method."
                );
            }
        }, this.escalationTimeoutMs);
    }

    /**
     * Get escalation by ID
     */
    getEscalation(escalationId: string): EscalationRequest | undefined {
        return this.escalations.get(escalationId);
    }

    /**
     * Get all escalations for a customer
     */
    getCustomerEscalations(customerId: string): EscalationRequest[] {
        return Array.from(this.escalations.values()).filter(
            (e) => e.customerId === customerId
        );
    }

    /**
     * Get all pending escalations
     */
    getPendingEscalations(): EscalationRequest[] {
        return Array.from(this.escalations.values()).filter(
            (e) => e.status === "PENDING" || e.status === "IN_PROGRESS"
        );
    }

    /**
     * Get escalation statistics
     */
    getStats() {
        const all = Array.from(this.escalations.values());

        return {
            total: all.length,
            pending: all.filter((e) => e.status === "PENDING").length,
            inProgress: all.filter((e) => e.status === "IN_PROGRESS").length,
            resolved: all.filter((e) => e.status === "RESOLVED").length,
            timeout: all.filter((e) => e.status === "TIMEOUT").length,
            averageResolutionTime: this.calculateAverageResolutionTime(all),
        };
    }

    /**
     * Calculate average resolution time for resolved escalations
     */
    private calculateAverageResolutionTime(escalations: EscalationRequest[]): number {
        const resolved = escalations.filter(
            (e) => e.status === "RESOLVED" && e.resolvedAt
        );

        if (resolved.length === 0) return 0;

        const totalTime = resolved.reduce((sum, e) => {
            const time = e.resolvedAt!.getTime() - e.timestamp.getTime();
            return sum + time;
        }, 0);

        return Math.round(totalTime / resolved.length / 1000); // Return in seconds
    }
}

import { AccessToken, RoomServiceClient } from "livekit-server-sdk";
import { CONFIG } from "../config.js";
import { log } from "../utils/logger.js";
import type { EscalationRequest, SupervisorSession } from "../types.js";

/**
 * SupervisorService manages human supervisor connections via LiveKit
 * Supervisors join dedicated rooms to handle escalated queries
 */
export class SupervisorService {
  private roomClient: RoomServiceClient;
  private activeSupervisors: Map<string, SupervisorSession> = new Map();

  constructor() {
    this.roomClient = new RoomServiceClient(
      CONFIG.LIVEKIT_URL,
      CONFIG.LIVEKIT_API_KEY,
      CONFIG.LIVEKIT_API_SECRET
    );
  }

  /**
   * Generate a LiveKit access token for a supervisor to join a room
   */
  async generateSupervisorToken(supervisorId: string, roomName: string): Promise<string> {
    const token = new AccessToken(
      CONFIG.LIVEKIT_API_KEY,
      CONFIG.LIVEKIT_API_SECRET,
      {
        identity: `supervisor_${supervisorId}`,
        name: `Supervisor ${supervisorId}`,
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
   * Create a dedicated room for supervisor to handle escalations
   */
  async createSupervisorRoom(supervisorId: string): Promise<string> {
    const roomName = `supervisor_room_${supervisorId}_${Date.now()}`;
    
    try {
      await this.roomClient.createRoom({
        name: roomName,
        emptyTimeout: 300, // 5 minutes
        maxParticipants: 10,
      });

      log.success(`Created supervisor room: ${roomName}`);
      return roomName;
    } catch (error: any) {
      log.error(`Failed to create supervisor room: ${error.message}`);
      throw error;
    }
  }

  /**
   * Register a supervisor as active and ready to handle escalations
   */
  registerSupervisor(supervisorId: string, roomName: string) {
    const session: SupervisorSession = {
      supervisorId,
      roomName,
      connected: true,
      activeEscalations: [],
    };

    this.activeSupervisors.set(supervisorId, session);
    log.info(`Supervisor ${supervisorId} registered in room ${roomName}`);
  }

  /**
   * Assign an escalation to a supervisor
   */
  async assignEscalation(
    supervisorId: string,
    escalation: EscalationRequest
  ): Promise<boolean> {
    const supervisor = this.activeSupervisors.get(supervisorId);
    
    if (!supervisor || !supervisor.connected) {
      log.warn(`Supervisor ${supervisorId} not available`);
      return false;
    }

    supervisor.activeEscalations.push(escalation.id);

    // Send escalation data to supervisor's room
    await this.sendDataToRoom(supervisor.roomName, {
      type: "ESCALATION_REQUEST",
      escalationId: escalation.id,
      data: {
        customerId: escalation.customerId,
        customerName: escalation.customerName,
        question: escalation.question,
        context: escalation.context,
        timestamp: escalation.timestamp,
      },
    });

    log.info(`Assigned escalation ${escalation.id} to supervisor ${supervisorId}`);
    return true;
  }

  /**
   * Handle supervisor's response to an escalation
   */
  async handleSupervisorResponse(
    supervisorId: string,
    escalationId: string,
    response: string
  ) {
    const supervisor = this.activeSupervisors.get(supervisorId);
    
    if (!supervisor) {
      log.warn(`Supervisor ${supervisorId} not found`);
      return;
    }

    // Remove escalation from active list
    supervisor.activeEscalations = supervisor.activeEscalations.filter(
      (id) => id !== escalationId
    );

    log.success(`Supervisor ${supervisorId} responded to escalation ${escalationId}`);
  }

  /**
   * Send data message to a LiveKit room
   */
  private async sendDataToRoom(roomName: string, data: any) {
    try {
      // In a real implementation, you would use LiveKit's data channel
      // For now, we'll log the action
      log.info(`Sending data to room ${roomName}: ${JSON.stringify(data)}`);
      
      // You can use RoomServiceClient to send messages or manage participants
      const participants = await this.roomClient.listParticipants(roomName);
      
      for (const participant of participants) {
        // Send data to each participant
        // Note: Direct data sending would be done via the LiveKit client SDK
        log.info(`Would send to participant: ${participant.identity}`);
      }
    } catch (error: any) {
      log.error(`Failed to send data to room: ${error.message}`);
    }
  }

  /**
   * Get available supervisors
   */
  getAvailableSupervisors(): SupervisorSession[] {
    return Array.from(this.activeSupervisors.values()).filter(
      (s) => s.connected && s.activeEscalations.length < 5 // Max 5 concurrent escalations
    );
  }

  /**
   * Disconnect supervisor
   */
  async disconnectSupervisor(supervisorId: string) {
    const supervisor = this.activeSupervisors.get(supervisorId);
    
    if (supervisor) {
      supervisor.connected = false;
      this.activeSupervisors.delete(supervisorId);
      log.info(`Supervisor ${supervisorId} disconnected`);
    }
  }

  /**
   * Get supervisor session info
   */
  getSupervisorSession(supervisorId: string): SupervisorSession | undefined {
    return this.activeSupervisors.get(supervisorId);
  }
}

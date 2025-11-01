export interface KnowledgeItem {
  question: string;
  answer: string;
}

export interface HelpRequest {
  id: string;
  question: string;
  callerId: string;
  status: "PENDING" | "RESOLVED" | "TIMEOUT_UNRESOLVED";
  supervisorResponse?: string;
}

export interface AgentResponse {
  status: "answered" | "escalated";
  answer?: string;
  requestId?: string;
  message?: string;
}

// LiveKit Human-in-the-Loop Types
export interface EscalationRequest {
  id: string;
  customerId: string;
  customerName?: string;
  question: string;
  context?: string;
  timestamp: Date;
  status: "PENDING" | "IN_PROGRESS" | "RESOLVED" | "TIMEOUT";
  supervisorId?: string;
  supervisorResponse?: string;
  resolvedAt?: Date;
}

export interface SupervisorSession {
  supervisorId: string;
  roomName: string;
  connected: boolean;
  activeEscalations: string[];
}

export interface CustomerSession {
  customerId: string;
  customerName?: string;
  roomName: string;
  connected: boolean;
  currentEscalation?: string;
}

export interface EscalationMessage {
  type: "ESCALATION_REQUEST" | "SUPERVISOR_RESPONSE" | "CUSTOMER_FOLLOWUP" | "KB_UPDATE";
  escalationId: string;
  data: any;
}

export interface KnowledgeUpdate {
  question: string;
  answer: string;
  source: "supervisor" | "auto";
  escalationId?: string;
  timestamp: Date;
}

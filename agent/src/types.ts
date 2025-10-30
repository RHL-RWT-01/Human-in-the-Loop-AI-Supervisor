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

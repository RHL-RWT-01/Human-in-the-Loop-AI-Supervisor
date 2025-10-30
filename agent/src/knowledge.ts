import type { KnowledgeItem } from "./types.js";

export class KnowledgeBase {
  private knowledge: KnowledgeItem[];

  constructor(initial: KnowledgeItem[] = []) {
    this.knowledge = initial;
  }

  findAnswer(question: string): string | null {
    const q = question.toLowerCase();
    for (const item of this.knowledge) {
      if (q.includes(item.question.toLowerCase()) || item.question.toLowerCase().includes(q)) {
        return item.answer;
      }
    }
    return null;
  }

  addEntry(question: string, answer: string) {
    this.knowledge.push({ question, answer });
  }

  printAll() {
    console.log("🧠 Current Knowledge Base:");
    this.knowledge.forEach((k, i) => console.log(`${i + 1}. ${k.question} → ${k.answer}`));
  }
}

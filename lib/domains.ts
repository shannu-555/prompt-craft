export interface DomainQuestion {
  id: string;
  label: string;
  placeholder?: string;
  required?: boolean;
}

export interface DomainConfig {
  id: string;
  name: string;
  description: string;
  questions: DomainQuestion[];
}

export const DOMAINS: DomainConfig[] = [];

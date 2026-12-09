export type BankHubMode = 'sandbox' | 'production';

export interface BankHubStatusDto {
  mode: BankHubMode | null;
  linked: boolean;
  canUnlink: boolean;
}

export interface BankHubLinkDto {
  url: string;
}

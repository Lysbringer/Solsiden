import type { ContentBlock, Inline } from './project';
export interface Paragraph { id: string; original: string; translation: string }
export interface Project { schemaVersion?: 2 | 3 | 4; blocks?: ContentBlock[]; id: string; title: string; url: string; paragraphs: Paragraph[]; updatedAt: string }
export type AIServiceId = 'OpenAI' | 'Anthropic' | 'xAI';
/** limit is null when the account has no usable cap. */
export interface DeepLUsage { count: number; limit: number | null }
export type DeepLResult =
 | { ok: true; usage: DeepLUsage }
 | { ok: false; kind: 'missing' | 'rejected' | 'network' | 'other'; message: string };
export interface AIServiceInfo { id: AIServiceId; label: string; configured: boolean; model: string; defaultModel: string }
export interface DeepLPanelBounds { x: number; y: number; width: number; height: number }
export type UpdateStatus = 'disabled' | 'idle' | 'checking' | 'none' | 'available' | 'downloading' | 'ready' | 'error';
export interface UpdateState {
 status: UpdateStatus;
 currentVersion: string;
 /** Version offered by the release feed, when known. */
 version?: string;
 /** Download progress, 0-100. */
 percent?: number;
 /** Which step failed when status is 'error'. */
 failed?: 'check' | 'download' | 'install';
 error?: string;
 checkedAt?: string;
}
export interface DesktopAPI {
 readonly isDeveloperEdition: boolean;
 suggestDeepLHeadline(headline: Inline[], context: string): Promise<Inline[]>;
 openDeepLPanel(id: string, source: string, bounds: DeepLPanelBounds): Promise<void>;
 positionDeepLPanel(id: string, bounds: DeepLPanelBounds): void;
 closeDeepLPanel(id: string): Promise<void>;
 readDeepLTranslation(id: string): Promise<string>;
 copyFormattedBokmal(project: Project): Promise<void>;
 translateDeepL(rows: import('./project').Inline[][]): Promise<import('./project').Inline[][]>;
 previewImage(url: string): Promise<string>;
 cancelExtraction(requestId: string): Promise<void>;
 extract(url: string, requestId?: string): Promise<import('./future-services').ExtractedArticle>;
 onCloseCheck(check: () => boolean): () => void;
 deleteArticles(ids:string[]): Promise<void>;
 deleteArticle(id:string): Promise<void>;
 list(): Promise<Project[]>;
 save(project: Project): Promise<Project>;
 setDirty(dirty: boolean): void;
 updateState(): Promise<UpdateState>;
 checkForUpdates(): Promise<UpdateState>;
 downloadUpdate(): Promise<UpdateState>;
 /** Asks to restart into the downloaded update. Unsaved work is checked first. */
 installUpdate(): Promise<void>;
 onUpdateState(listener: (state: UpdateState) => void): () => void;
 deepLUsage(): Promise<DeepLResult>;
 verifyAndSaveDeepLKey(key: string): Promise<DeepLResult>;
 saveDeepLKeyUnverified(key: string): Promise<void>;
 removeDeepLKey(): Promise<void>;
 aiServices(): Promise<AIServiceInfo[]>;
 /** A blank key keeps the stored key. */
 saveAIService(id: AIServiceId, key: string, model: string): Promise<void>;
 removeAIService(id: AIServiceId): Promise<void>;
 aiModels(id: AIServiceId): Promise<string[]>;
 translateWithAI(id: AIServiceId, rows: string[][]): Promise<string[][]>;
 openDeepLPage(url: string): Promise<void>;
}
declare global { interface Window { desktop: DesktopAPI } }

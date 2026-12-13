import type { ContentBlock, Inline } from './project';
import type { SourceLanguage } from './source-language';
export interface Paragraph { id: string; original: string; translation: string }
/** `sourceLanguage`: the language the article is translated from. Missing in older articles, which are English. */
export interface Project { schemaVersion?: 2 | 3 | 4; blocks?: ContentBlock[]; id: string; title: string; url: string; paragraphs: Paragraph[]; updatedAt: string; sourceLanguage?: SourceLanguage }
export type AIServiceId = 'OpenAI' | 'Anthropic' | 'xAI';
/** limit is null when the account has no usable cap. */
export interface DeepLUsage { count: number; limit: number | null }
export type DeepLResult =
 | { ok: true; usage: DeepLUsage }
 | { ok: false; kind: 'missing' | 'rejected' | 'network' | 'other'; message: string };
export interface AIServiceInfo { id: AIServiceId; label: string; configured: boolean; model: string; defaultModel: string }
export interface DeepLPanelBounds { x: number; y: number; width: number; height: number }
/** Progress of one picture in the «Ferdig artikkel» popup. `fallback`: the website's version failed and the saved address was used. */
export type FinishedPictureState = 'fetching' | 'ready' | 'fallback' | 'failed';
export interface FinishedPictureUpdate { session: string; id: string; state: FinishedPictureState; url?: string; mime?: string; width?: number; height?: number; bytes?: number; dataUrl?: string; error?: string }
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
 suggestDeepLHeadline(headline: Inline[], context: string, language: SourceLanguage): Promise<Inline[]>;
 openDeepLPanel(id: string, source: string, bounds: DeepLPanelBounds, language: SourceLanguage): Promise<void>;
 positionDeepLPanel(id: string, bounds: DeepLPanelBounds): void;
 closeDeepLPanel(id: string): Promise<void>;
 readDeepLTranslation(id: string): Promise<string>;
 translateDeepL(rows: import('./project').Inline[][], language: SourceLanguage): Promise<import('./project').Inline[][]>;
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
 translateWithAI(id: AIServiceId, rows: string[][], language: SourceLanguage): Promise<string[][]>;
 openDeepLPage(url: string): Promise<void>;
 sendFeedback(input: import('./feedback').FeedbackSubmission): Promise<import('./feedback').FeedbackResult>;
 /** «Ferdig artikkel»: starts fetching the pictures; progress arrives through onFinishedPicture. */
 fetchFinishedPictures(session: string, pictures: { id: string; candidates: string[] }[]): Promise<void>;
 onFinishedPicture(listener: (update: FinishedPictureUpdate) => void): () => void;
 /** Stops fetching, drops the pictures and cancels a Word save in progress. */
 closeFinishedPictures(session: string): Promise<void>;
 copyFinishedArticle(project: Project, session: string): Promise<void>;
 /** Opens the save dialog; resolves to a one-time token for the chosen file, or null when cancelled. */
 chooseWordFile(session: string, title: string): Promise<string | null>;
 saveWordFile(token: string, project: Project, session: string, converted: { id: string; data: Uint8Array }[]): Promise<{ path: string; omitted: number }>;
}
declare global { interface Window { desktop: DesktopAPI } }

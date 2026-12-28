// The build for older browsers. The other one stops in those of 2024, and clients open files with whatever they have.
import { GlobalWorkerOptions, VerbosityLevel, getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PDFDocumentLoadingTask } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = workerUrl;
/** Forms, scripts and links in it do nothing. What is wrong with somebody's file is nothing for the console. */
export const openPdf = (from: { url: string } | { data: Uint8Array }): PDFDocumentLoadingTask => getDocument({ ...from, withCredentials: true, enableXfa: false, stopAtErrors: false, verbosity: VerbosityLevel.ERRORS });

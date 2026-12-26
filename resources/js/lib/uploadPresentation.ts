import type { UploadConnectionState } from '@/types/upload-transport';

const byteFormatter = new Intl.NumberFormat(undefined, {
    style: 'unit',
    unit: 'byte',
    notation: 'compact',
    maximumFractionDigits: 1,
});

export function formatBytes(bytes: number): string {
    return byteFormatter.format(bytes);
}

export function formatSpeed(bytesPerSecond: number): string {
    return bytesPerSecond > 0
        ? `${formatBytes(bytesPerSecond)}/s`
        : 'Calculating…';
}

export function formatEta(seconds: number | null): string {
    if (seconds === null || !Number.isFinite(seconds)) {
        return 'Calculating…';
    }

    if (seconds < 60) {
        return `${Math.max(1, Math.ceil(seconds))} sec`;
    }

    const minutes = Math.ceil(seconds / 60);

    return minutes < 60
        ? `${minutes} min`
        : `${Math.floor(minutes / 60)} hr ${minutes % 60} min`;
}

export const connectionLabels: Record<UploadConnectionState, string> = {
    ready: 'Ready to resume',
    authorizing: 'Authorizing',
    uploading: 'Uploading',
    retrying: 'Retrying',
    offline: 'Waiting for connection',
    paused: 'Paused',
    error: 'Needs attention',
    received: 'Validating',
    cancelled: 'Cancelled',
};

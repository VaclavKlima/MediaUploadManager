import { computed, shallowReactive } from 'vue';
import type { ReviewedEpisodeMapping } from '@/composables/useSeriesUploadWizard';
import type {
    ConfirmationResponse,
    PathPreview,
    UploadSessionStatus,
} from '@/types/movie-upload';
import type { ConfirmedSeries, SeriesBatchPreview } from '@/types/series';
import type { UploadConnectionState } from '@/types/upload-transport';

export type QueuedMovie = {
    kind: 'movie';
    id: string;
    file: File;
    movie: ConfirmationResponse;
    preview: PathPreview;
    diskId: string;
    replacementConfirmed: boolean;
    uploadUuid?: string;
};

export type QueuedShow = {
    kind: 'show';
    id: string;
    files: File[];
    series: ConfirmedSeries;
    mappings: ReviewedEpisodeMapping[];
    preview: SeriesBatchPreview;
    diskId: string;
};

export type QueuedTitle = QueuedMovie | QueuedShow;

export type MovieFailure = {
    message: string;
    uploadUuid?: string;
    canRetry: boolean;
};

export function movieReady({
    diskId,
    preview,
    replacementConfirmed,
}: QueuedMovie): boolean {
    if (!preview.disks.some((disk) => disk.eligible && disk.id === diskId)) {
        return false;
    }

    return preview.can_replace_current_primary
        ? !!preview.replaceable && replacementConfirmed
        : preview.can_start_new_upload;
}

export function movieOutcome(
    status: UploadSessionStatus | undefined,
    connection: UploadConnectionState,
) {
    if (
        status === 'completed' ||
        status === 'cancelled' ||
        status === 'expired'
    ) {
        return status;
    }

    if (
        !status ||
        status === 'failed' ||
        (connection === 'error' && status !== 'processing')
    ) {
        return 'failed';
    }

    return null;
}

export function describeTitle(item: QueuedTitle) {
    const disk = item.preview.disks.find((disk) => disk.id === item.diskId);
    const common = { id: item.id, disk: disk?.label || item.diskId };

    if (item.kind === 'movie') {
        return {
            ...common,
            name: item.movie.data.title,
            year: item.movie.data.release_year,
            poster: item.movie.data.poster_url,
            bytes: item.file.size,
            episodes: [],
        };
    }

    return {
        ...common,
        name: item.series.name,
        year: item.series.first_air_year,
        poster: item.series.poster_url,
        bytes: item.preview.declared_bytes,
        episodes: item.preview.items.map((episode) => ({
            id: episode.series_episode_id,
            name: `${episode.episode_identity} · ${episode.episode_title}`,
            bytes: episode.declared_size,
        })),
    };
}

export type TitleSummary = ReturnType<typeof describeTitle>;

function queueConflict(items: QueuedTitle[]): string | null {
    const movies = new Set<number>();
    const episodes = new Set<number>();
    const homes = new Map<number, string>();

    for (const item of items) {
        if (item.kind === 'movie') {
            if (movies.has(item.movie.media_item_id)) {
                return `${item.movie.data.title} is already in this queue.`;
            }

            movies.add(item.movie.media_item_id);
            continue;
        }

        const home = homes.get(item.series.id) ?? item.series.home_disk_id;

        if (home && home !== item.diskId) {
            return `${item.series.name} must stay on the same disk for every batch.`;
        }

        homes.set(item.series.id, item.diskId);

        for (const episode of item.preview.items) {
            if (episodes.has(episode.series_episode_id)) {
                return `${item.series.name} ${episode.episode_identity} is already in this queue.`;
            }

            episodes.add(episode.series_episode_id);
        }
    }

    return null;
}

export function useUploadQueue() {
    // Only the first title owns a mounted uploader. Enqueuing never reserves storage.
    const pending = shallowReactive<QueuedTitle[]>([]);
    const active = computed<QueuedTitle | undefined>(() => pending[0]);
    const finished = shallowReactive<(TitleSummary & { skipped: number })[]>(
        [],
    );
    const failed = shallowReactive<(MovieFailure & { item: QueuedMovie })[]>(
        [],
    );

    function enqueue(items: QueuedTitle[]): string | null {
        const conflict = queueConflict([...pending, ...items]);

        if (!conflict) {
            pending.push(...items);
        }

        return conflict;
    }

    function move(id: string, delta: -1 | 1): void {
        const index = pending.findIndex((item) => item.id === id);
        const target = index + delta;

        if (index > 0 && target > 0 && target < pending.length) {
            [pending[index], pending[target]] = [
                pending[target],
                pending[index],
            ];
        }
    }

    function remove(id: string): void {
        const index = pending.findIndex((item) => item.id === id);

        if (index > 0) {
            pending.splice(index, 1);
        }
    }

    function finish(id: string, skipped: number): void {
        if (active.value?.id !== id) {
            return;
        }

        // History must not retain local files, fingerprints or credentials.
        finished.unshift({ ...describeTitle(active.value), skipped });
        pending.shift();
    }

    function failMovie(id: string, failure: MovieFailure): void {
        const item = active.value;

        if (item?.id !== id || item.kind !== 'movie') {
            return;
        }

        failed.push({ item, ...failure });
        pending.shift();
    }

    function retry(id: string): string | null {
        const index = failed.findIndex((failure) => failure.item.id === id);
        const failure = failed[index];

        if (!failure?.canRetry) {
            return null;
        }

        const conflict = enqueue([
            { ...failure.item, uploadUuid: failure.uploadUuid },
        ]);

        if (!conflict) {
            failed.splice(index, 1);
        }

        return conflict;
    }

    const waiting = computed(() => pending.slice(1).map(describeTitle));
    const totals = computed(() => {
        const processed = finished.reduce(
            (count, title) => count + (title.episodes.length || 1),
            failed.length,
        );
        const remaining = active.value
            ? [describeTitle(active.value), ...waiting.value]
            : [];

        return {
            processed,
            titles: finished.length + failed.length + pending.length,
            files: remaining.reduce(
                (n, title) => n + (title.episodes.length || 1),
                processed,
            ),
            bytes:
                [...finished, ...remaining].reduce(
                    (n, title) => n + title.bytes,
                    0,
                ) + failed.reduce((n, { item }) => n + item.file.size, 0),
            skipped: finished.reduce((n, title) => n + title.skipped, 0),
        };
    });

    return {
        active,
        waiting,
        finished,
        failed,
        totals,
        enqueue,
        move,
        remove,
        finish,
        failMovie,
        retry,
    };
}

<script setup lang="ts">
import { Film, LoaderCircle, Search, X } from '@lucide/vue';
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useMovieUploadWizard } from '@/composables/useMovieUploadWizard';
import { formatBytes } from '@/lib/uploadPresentation';
import { movieReady } from '@/lib/uploadQueue';
import type { QueuedMovie } from '@/lib/uploadQueue';
import type { MovieSummary } from '@/types/movie-upload';

type Row = {
    id: number;
    file: File;
    matches: MovieSummary[];
    match: MovieSummary | null;
    search: string;
    error: string;
    draft: QueuedMovie | null;
};

const props = defineProps<{ files: File[] }>();
const emit = defineEmits<{ queue: [items: QueuedMovie[]] }>();
const wizard = useMovieUploadWizard('queue');
const rows = ref<Row[]>(
    props.files.map((file, id) => ({
        id,
        file,
        matches: [],
        match: null,
        search: '',
        error: '',
        draft: null,
    })),
);
const busy = ref(false);
const storage = ref(false);
const searching = ref<Row | null>(null);
const progress = ref('');
let disposed = false;
let retryTimer: number | undefined;

const duplicates = computed(() => {
    const ids = rows.value.map((row) => row.match?.tmdb_id).filter(Boolean);

    return new Set(ids).size < ids.length;
});
const drafts = computed(() =>
    rows.value.flatMap((row) => (row.draft ? [row.draft] : [])),
);
const canQueue = computed(
    () =>
        !busy.value &&
        drafts.value.length === rows.value.length &&
        drafts.value.every(movieReady),
);

function applyStorage(event: Event): void {
    const select = event.target as HTMLSelectElement;

    for (const draft of drafts.value) {
        if (
            draft.preview.disks.some(
                (disk) => disk.eligible && disk.id === select.value,
            )
        ) {
            draft.diskId = select.value;
        }
    }

    select.value = '';
}

function setMatches(row: Row): void {
    row.matches = wizard.results.value;
    row.match = row.matches[0] ?? null;
    row.error =
        wizard.lookupError.value ||
        (row.match ? '' : 'No match found. Search for another title or ID.');
    row.draft = null;
}

async function search(row: Row): Promise<void> {
    if (busy.value || !row.search.trim()) {
        return;
    }

    busy.value = true;
    wizard.searchInput.value = row.search;
    await wizard.runSmartSearch();
    setMatches(row);
    busy.value = false;
}

async function checkMovie(row: Row): Promise<void> {
    if (!row.match || row.draft?.movie.data.tmdb_id === row.match.tmdb_id) {
        return;
    }

    row.draft = null;
    await wizard.confirmMatch(row.file, row.match);
    const movie = wizard.confirmedMovie.value;
    const preview = wizard.pathPreview.value;

    if (!movie || !preview || movie.data.tmdb_id !== row.match.tmdb_id) {
        row.error =
            wizard.lookupError.value ||
            wizard.previewError.value ||
            'Could not check this movie. Try again.';

        return;
    }

    row.error = '';
    row.draft = {
        kind: 'movie',
        id: crypto.randomUUID(),
        file: row.file,
        movie,
        preview,
        diskId: '',
        replacementConfirmed: false,
    };
}

// Confirmation creates library identities. Only the second pass, requested
// explicitly by the user, may confirm the suggested matches.
async function review(step: 'suggest' | 'confirm'): Promise<void> {
    if (busy.value) {
        return;
    }

    busy.value = true;
    storage.value = step === 'confirm';
    searching.value = null;

    for (const [index, row] of rows.value.entries()) {
        if (disposed) {
            return;
        }

        do {
            progress.value = `${storage.value ? 'Checking storage' : 'Finding matches'} · ${index + 1} of ${rows.value.length}`;

            if (step === 'suggest') {
                await wizard.selectSource(row.file);
                setMatches(row);
                row.search =
                    wizard.parsedFilename.value?.title ?? row.file.name;
            } else {
                await checkMovie(row);
            }

            if (!wizard.lookupRetryAfter.value || disposed) {
                break;
            }

            progress.value = `Lookup limit reached. Retrying automatically in ${wizard.lookupRetryAfter.value} seconds.`;
            await new Promise<void>((resolve) => {
                retryTimer = window.setTimeout(
                    resolve,
                    wizard.lookupRetryAfter.value * 1000,
                );
            });
        } while (!disposed);
    }

    busy.value = false;
    progress.value = '';
}

onMounted(() => void review('suggest'));
onBeforeUnmount(() => {
    disposed = true;
    window.clearTimeout(retryTimer);
});
</script>

<template>
    <div class="flex min-h-0 flex-col gap-4">
        <p v-if="!storage" class="text-sm text-muted-foreground">
            Check the suggested TMDB match for each file before choosing
            storage.
        </p>
        <div
            v-else
            class="flex flex-wrap items-center justify-between gap-2 text-sm"
        >
            <span>Storage is reserved when each movie starts.</span>
            <select
                v-if="drafts.length > 1"
                class="rounded-md border bg-background p-2"
                aria-label="Apply storage to all eligible movies"
                :disabled="busy"
                @change="applyStorage"
            >
                <option value="" disabled selected>
                    Apply disk to all eligible
                </option>
                <option
                    v-for="disk in drafts[0].preview.disks"
                    :key="disk.id"
                    :value="disk.id"
                >
                    {{ disk.label }}
                </option>
            </select>
        </div>
        <ul class="min-h-0 divide-y overflow-y-auto rounded-xl border">
            <li
                v-for="(row, index) in rows"
                :key="row.id"
                class="flex gap-3 p-3 sm:p-4"
            >
                <img
                    v-if="row.match?.poster_url"
                    :src="row.match.poster_url"
                    alt=""
                    class="hidden h-21 w-14 rounded-md object-cover sm:block"
                />
                <span
                    v-else
                    class="hidden h-21 w-14 shrink-0 items-center justify-center rounded-md bg-muted sm:flex"
                    ><Film class="size-5 text-muted-foreground"
                /></span>
                <div class="flex min-w-0 flex-1 flex-col gap-2">
                    <p class="text-xs break-all text-muted-foreground">
                        {{ row.file.name }} · {{ formatBytes(row.file.size) }}
                    </p>
                    <template v-if="!storage">
                        <div class="flex items-center gap-2">
                            <select
                                v-model="row.match"
                                :aria-label="`TMDB match for ${row.file.name}`"
                                class="h-9 min-w-0 flex-1 rounded-md border bg-background px-2 text-sm"
                                :disabled="!row.matches.length || busy"
                            >
                                <option v-if="!row.match" :value="null">
                                    No match selected
                                </option>
                                <option
                                    v-for="movie in row.matches"
                                    :key="movie.tmdb_id"
                                    :value="movie"
                                >
                                    {{ movie.title }} ({{
                                        movie.release_year ?? 'Year unknown'
                                    }}) · TMDB {{ movie.tmdb_id }}
                                </option>
                            </select>
                            <Button
                                size="icon"
                                variant="outline"
                                :disabled="busy"
                                :aria-label="`Search for ${row.file.name}`"
                                @click="
                                    searching = searching === row ? null : row
                                "
                                ><Search
                            /></Button>
                        </div>
                        <form
                            v-if="searching === row || (!busy && !row.match)"
                            class="flex gap-2"
                            @submit.prevent="search(row)"
                        >
                            <Input
                                v-model="row.search"
                                placeholder="Title, TMDB ID or IMDb ID"
                                :aria-label="`Search query for ${row.file.name}`"
                                :disabled="busy"
                            />
                            <Button :disabled="busy || !row.search.trim()"
                                >Search</Button
                            >
                        </form>
                    </template>
                    <template v-else-if="row.draft">
                        <div
                            class="flex flex-wrap items-center justify-between gap-2"
                        >
                            <span class="text-sm font-semibold"
                                >{{ row.draft.movie.data.title }}
                                {{ row.draft.movie.data.release_year }}</span
                            >
                            <select
                                v-model="row.draft.diskId"
                                :aria-label="`Storage for ${row.file.name}`"
                                class="max-w-full rounded-md border bg-background p-2 text-sm"
                            >
                                <option disabled value="">Choose disk</option>
                                <option
                                    v-for="disk in row.draft.preview.disks"
                                    :key="disk.id"
                                    :value="disk.id"
                                    :disabled="!disk.eligible"
                                >
                                    {{ disk.label }} ·
                                    {{
                                        disk.eligible &&
                                        disk.projected_usable_bytes !== null
                                            ? `${formatBytes(disk.projected_usable_bytes)} left`
                                            : (disk.reasons[0]?.message ??
                                              'Unavailable')
                                    }}
                                </option>
                            </select>
                        </div>
                        <p class="text-xs break-all text-muted-foreground">
                            {{ row.draft.preview.relative_path }}
                        </p>
                        <label
                            v-if="
                                row.draft.preview.can_replace_current_primary &&
                                row.draft.preview.replaceable
                            "
                            class="flex items-start gap-2 rounded-md bg-amber-500/10 p-3 text-xs leading-5 break-all text-amber-900 dark:text-amber-200"
                        >
                            <input
                                v-model="row.draft.replacementConfirmed"
                                type="checkbox"
                                class="mt-1 shrink-0"
                            />
                            Permanently replace
                            {{ row.draft.preview.replaceable.relative_path }} on
                            {{
                                row.draft.preview.replaceable.disk.label ||
                                row.draft.preview.replaceable.disk.id
                            }}
                            ({{
                                formatBytes(
                                    row.draft.preview.replaceable.size_bytes,
                                )
                            }}) after validation.
                        </label>
                        <p
                            v-if="
                                !row.draft.preview.disks.some(
                                    (disk) => disk.eligible,
                                )
                            "
                            role="alert"
                            class="text-sm text-destructive"
                        >
                            {{
                                row.draft.preview.blockers[0]?.message ??
                                'No disk can accept this movie.'
                            }}
                        </p>
                    </template>
                    <p
                        v-if="row.error"
                        role="alert"
                        class="text-sm text-destructive"
                    >
                        {{ row.error }}
                    </p>
                </div>
                <Button
                    v-if="rows.length > 1"
                    size="icon-sm"
                    variant="ghost"
                    :disabled="busy"
                    :aria-label="`Exclude ${row.file.name}`"
                    @click="rows.splice(index, 1)"
                    ><X
                /></Button>
            </li>
        </ul>
        <p v-if="duplicates" role="alert" class="text-sm text-destructive">
            Choose a different movie for each file or remove the duplicate.
        </p>
        <div class="flex flex-wrap items-center justify-end gap-2">
            <p
                v-if="progress"
                role="status"
                class="mr-auto flex items-center gap-2 text-sm"
            >
                <LoaderCircle class="size-4 motion-safe:animate-spin" />{{
                    progress
                }}
            </p>
            <Button
                v-if="!storage"
                :disabled="busy || duplicates || rows.some((row) => !row.match)"
                @click="review('confirm')"
                >Confirm matches</Button
            >
            <template v-else>
                <Button
                    variant="outline"
                    :disabled="busy"
                    @click="storage = false"
                    >Change matches</Button
                >
                <Button
                    v-if="drafts.length !== rows.length"
                    :disabled="busy"
                    @click="review('confirm')"
                    >Retry checks</Button
                >
                <Button
                    v-else
                    :disabled="!canQueue"
                    @click="emit('queue', drafts)"
                    >Queue {{ rows.length }}
                    {{ rows.length === 1 ? 'movie' : 'movies' }}</Button
                >
            </template>
        </div>
    </div>
</template>

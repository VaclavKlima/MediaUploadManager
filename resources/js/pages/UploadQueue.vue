<script setup lang="ts">
import { Head, Link, router } from '@inertiajs/vue3';
import {
    AlertTriangle,
    ArrowDown,
    ArrowUp,
    CheckCircle2,
    Film,
    Info,
    ListVideo,
    RotateCcw,
    Tv2,
    X,
} from '@lucide/vue';
import {
    computed,
    onBeforeUnmount,
    onMounted,
    ref,
    shallowRef,
    watch,
} from 'vue';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import MovieReview from '@/components/upload-queue/MovieReview.vue';
import MovieTransfer from '@/components/upload-queue/MovieTransfer.vue';
import ShowReview from '@/components/upload-queue/ShowReview.vue';
import ShowTransfer from '@/components/upload-queue/ShowTransfer.vue';
import TitleRow from '@/components/upload-queue/TitleRow.vue';
import UploadResultNotificationControl from '@/components/UploadResultNotificationControl.vue';
import { useUploadResultNotifications } from '@/composables/useUploadResultNotifications';
import { formatBytes } from '@/lib/uploadPresentation';
import { useUploadQueue } from '@/lib/uploadQueue';
import type { QueuedTitle } from '@/lib/uploadQueue';
import { dashboard } from '@/routes';
import { upload as movieUpload } from '@/routes/movies';
import { upload as showUpload } from '@/routes/series';
import { queue as uploadQueue } from '@/routes/uploads';

defineOptions({
    layout: {
        breadcrumbs: [
            { title: 'Dashboard', href: dashboard() },
            { title: 'Upload queue', href: uploadQueue() },
        ],
    },
});
defineProps<{ fingerprintWindowBytes: number }>();

const {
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
} = useUploadQueue();
const notifications = useUploadResultNotifications('queue');
const picker = ref<HTMLInputElement | null>(null);
const movies = shallowRef<File[]>([]);
const review = ref<'movie' | 'show' | null>(null);
const conflict = ref<string | null>(null);
const retryError = ref<string | null>(null);
const resolvedEpisodes = ref(0);
const hasWork = computed(
    () => !!active.value || !!review.value || failed.length > 0,
);
const result = computed(
    () =>
        `${totals.value.processed - totals.value.skipped - failed.length} uploaded · ${totals.value.skipped} skipped · ${failed.length} failed`,
);

function chooseMovies(event: Event): void {
    const input = event.target as HTMLInputElement;
    movies.value = Array.from(input.files ?? []);
    input.value = '';

    if (movies.value.length) {
        review.value = 'movie';
    }
}

function closeReview(): void {
    movies.value = [];
    review.value = null;
    conflict.value = null;
}

function add(items: QueuedTitle[]): void {
    conflict.value = enqueue(items);

    if (!conflict.value) {
        closeReview();
    }
}

function notify(result: 'completed' | 'failed', body: string): void {
    notifications.notifyUploadResult({
        uploadUuid: crypto.randomUUID(),
        result,
        body,
    });
}

watch(active, (current, previous) => {
    resolvedEpisodes.value = 0;

    if (!current && previous) {
        notify(failed.length ? 'failed' : 'completed', result.value);
    }
});

function beforeUnload(event: BeforeUnloadEvent): void {
    if (hasWork.value) {
        event.preventDefault();
        event.returnValue = true;
    }
}

let removeNavigationGuard: VoidFunction;
onMounted(() => {
    window.addEventListener('beforeunload', beforeUnload);
    removeNavigationGuard = router.on('before', (event) => {
        if (hasWork.value && !event.detail.visit.prefetch) {
            return window.confirm(
                'Leave the upload queue? Waiting titles and selections will be lost. Started uploads can be recovered from their upload pages.',
            );
        }
    });
});
onBeforeUnmount(() => {
    window.removeEventListener('beforeunload', beforeUnload);
    removeNavigationGuard();
});
</script>

<template>
    <div class="mx-auto flex w-full max-w-5xl flex-col gap-6 p-4 md:p-6 lg:p-8">
        <Head title="Upload queue" />
        <header class="flex flex-wrap items-center justify-between gap-4">
            <div>
                <h1 class="text-2xl font-semibold tracking-tight sm:text-3xl">
                    Upload queue
                </h1>
                <p
                    class="mt-1 text-sm text-muted-foreground"
                    aria-live="polite"
                >
                    <template v-if="totals.titles"
                        >{{ totals.titles }}
                        {{ totals.titles === 1 ? 'title' : 'titles' }} ·
                        <template v-if="active"
                            >File
                            {{
                                Math.min(
                                    totals.processed + resolvedEpisodes + 1,
                                    totals.files,
                                )
                            }}
                            of {{ totals.files }}</template
                        >
                        <template v-else
                            >{{ totals.files }}
                            {{
                                totals.files === 1 ? 'file' : 'files'
                            }}</template
                        >
                        · {{ formatBytes(totals.bytes) }}</template
                    >
                    <template v-else
                        >Movies and Shows, one file at a time.</template
                    >
                </p>
            </div>
            <div class="flex flex-wrap gap-2">
                <input
                    ref="picker"
                    class="hidden"
                    type="file"
                    multiple
                    accept=".mkv,.mp4,.m4v,.avi,.mov,.ts,.m2ts,.webm"
                    aria-label="Select movie files"
                    @change="chooseMovies"
                />
                <Button @click="picker?.click()"><Film /> Add movies</Button>
                <Button variant="outline" @click="review = 'show'"
                    ><Tv2 /> Add show</Button
                >
            </div>
        </header>

        <MovieTransfer
            v-if="active?.kind === 'movie'"
            :key="active.id"
            :item="active"
            @finish="finish"
            @fail="failMovie"
        />
        <ShowTransfer
            v-else-if="active?.kind === 'show'"
            :key="active.id"
            :item="active"
            :fingerprint-window-bytes="fingerprintWindowBytes"
            @finish="finish"
            @resolved="resolvedEpisodes = $event"
            @stopped="notify('failed', $event)"
        />
        <section
            v-else
            class="flex flex-col items-center gap-3 rounded-2xl border border-dashed bg-muted/10 px-6 py-14 text-center"
            role="status"
        >
            <span
                class="flex size-14 items-center justify-center rounded-xl bg-muted"
            >
                <ListVideo v-if="!totals.titles" class="size-7" />
                <AlertTriangle
                    v-else-if="failed.length"
                    class="size-7 text-amber-600"
                />
                <CheckCircle2 v-else class="size-7 text-emerald-600" />
            </span>
            <h2 class="text-lg font-semibold">
                {{ totals.titles ? 'Queue finished' : 'Your queue is empty' }}
            </h2>
            <p v-if="totals.titles" class="text-sm text-muted-foreground">
                {{ result }}
            </p>
            <p v-else class="max-w-sm text-sm leading-6 text-muted-foreground">
                Select multiple movies or a Show folder. Review matches and
                storage, then add them to start uploading automatically.
            </p>
        </section>

        <section v-if="waiting.length" class="space-y-3">
            <div class="flex items-center justify-between gap-2">
                <h2 class="font-semibold">
                    Up next
                    <span class="ml-1 rounded-md bg-muted px-2 py-1 text-xs">{{
                        waiting.length
                    }}</span>
                </h2>
                <span class="text-xs text-muted-foreground"
                    >Each file is validated before the next</span
                >
            </div>
            <ol class="divide-y overflow-hidden rounded-2xl border">
                <li v-for="(title, index) in waiting" :key="title.id">
                    <TitleRow :title="title">
                        <div class="flex shrink-0">
                            <Button
                                size="icon-sm"
                                variant="ghost"
                                :aria-label="`Move ${title.name} up`"
                                :disabled="index === 0"
                                @click="move(title.id, -1)"
                                ><ArrowUp
                            /></Button>
                            <Button
                                size="icon-sm"
                                variant="ghost"
                                :aria-label="`Move ${title.name} down`"
                                :disabled="index === waiting.length - 1"
                                @click="move(title.id, 1)"
                                ><ArrowDown
                            /></Button>
                            <Button
                                size="icon-sm"
                                variant="ghost"
                                class="hover:text-destructive sm:ml-2"
                                :aria-label="`Remove ${title.name}`"
                                @click="remove(title.id)"
                                ><X
                            /></Button>
                        </div>
                    </TitleRow>
                </li>
            </ol>
        </section>

        <section v-if="failed.length" class="space-y-3">
            <h2 class="flex items-center gap-2 font-semibold">
                <AlertTriangle class="size-4 text-amber-600" /> Needs attention
                · {{ failed.length }}
            </h2>
            <p v-if="retryError" role="alert" class="text-sm text-destructive">
                {{ retryError }}
            </p>
            <ul class="divide-y rounded-2xl border">
                <li
                    v-for="failure in failed"
                    :key="failure.item.id"
                    class="flex flex-wrap items-center justify-between gap-3 p-4"
                >
                    <div class="min-w-0 flex-1 text-sm">
                        <p class="font-medium">
                            {{ failure.item.movie.data.title }}
                        </p>
                        <p class="mt-1 text-muted-foreground">
                            {{ failure.message }}
                        </p>
                        <p
                            v-if="failure.uploadUuid"
                            class="mt-1 text-xs text-muted-foreground"
                        >
                            Retained on the server. Review or discard from
                            Upload movie.
                        </p>
                    </div>
                    <Button
                        v-if="failure.canRetry"
                        size="sm"
                        variant="outline"
                        @click="retryError = retry(failure.item.id)"
                        ><RotateCcw />
                        {{ active ? 'Retry at end' : 'Retry' }}</Button
                    >
                </li>
            </ul>
        </section>

        <details v-if="finished.length" class="rounded-2xl border">
            <summary class="cursor-pointer p-4 text-sm font-medium">
                Finished · {{ finished.length }}
            </summary>
            <ul class="divide-y border-t">
                <li v-for="title in finished" :key="title.id">
                    <TitleRow :title="title">
                        <span
                            v-if="title.skipped"
                            class="text-xs text-muted-foreground"
                            >{{ title.skipped }} skipped</span
                        >
                        <span
                            v-else
                            class="flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400"
                            ><CheckCircle2 class="size-4" /> Uploaded</span
                        >
                    </TitleRow>
                </li>
            </ul>
        </details>

        <p
            class="flex items-start gap-2 text-sm leading-6 text-muted-foreground"
        >
            <Info class="mt-1 size-4 shrink-0" />
            <span
                >Keep this page open. Leaving clears waiting titles. Resume
                interrupted transfers from
                <Link class="underline underline-offset-2" :href="movieUpload()"
                    >Upload movie</Link
                >
                or
                <Link class="underline underline-offset-2" :href="showUpload()"
                    >Upload show episodes</Link
                >.
            </span>
        </p>
        <UploadResultNotificationControl
            subject="Queue"
            :state="notifications.state.value"
            :error-message="notifications.requestError.value"
            @enable="notifications.requestPermission"
            @disable="notifications.disableNotifications"
            @test="notifications.sendTestNotification"
        />
        <Dialog :open="review !== null" @update:open="!$event && closeReview()">
            <DialogContent
                class="flex max-h-[92dvh] flex-col overflow-hidden p-4 sm:p-6"
                :class="review === 'show' ? 'sm:max-w-5xl' : 'sm:max-w-3xl'"
                @pointer-down-outside.prevent
            >
                <DialogHeader>
                    <DialogTitle>{{
                        review === 'movie' ? 'Review movies' : 'Add show'
                    }}</DialogTitle>
                    <DialogDescription
                        >New titles join the end of the queue. An empty queue
                        starts automatically.</DialogDescription
                    >
                </DialogHeader>
                <MovieReview
                    v-if="review === 'movie'"
                    :files="movies"
                    @queue="add"
                />
                <ShowReview
                    v-if="review === 'show'"
                    :fingerprint-window-bytes="fingerprintWindowBytes"
                    @queue="add"
                />
                <p
                    v-if="conflict"
                    class="text-sm text-destructive"
                    role="alert"
                >
                    {{ conflict }}
                </p>
            </DialogContent>
        </Dialog>
        <div class="flex items-center gap-3 text-xs text-muted-foreground">
            <img
                src="/images/tmdb-logo.svg"
                alt="The Movie Database (TMDB)"
                class="w-16"
            />
            Uses the TMDB API; not endorsed or certified by TMDB.
        </div>
    </div>
</template>

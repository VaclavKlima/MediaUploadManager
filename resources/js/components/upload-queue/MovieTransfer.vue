<script setup lang="ts">
import {
    CloudUpload,
    Film,
    HardDrive,
    Pause,
    Play,
    SkipForward,
} from '@lucide/vue';
import { useOnline } from '@vueuse/core';
import { computed, onMounted, ref, watch, watchEffect } from 'vue';
import { Button } from '@/components/ui/button';
import { useMovieUploadWizard } from '@/composables/useMovieUploadWizard';
import {
    connectionLabels,
    formatBytes,
    formatEta,
    formatSpeed,
} from '@/lib/uploadPresentation';
import { describeTitle, movieOutcome } from '@/lib/uploadQueue';
import type { MovieFailure, QueuedMovie } from '@/lib/uploadQueue';

const props = defineProps<{ item: QueuedMovie }>();
const emit = defineEmits<{
    finish: [id: string, skipped: number];
    fail: [id: string, failure: MovieFailure];
}>();
const wizard = useMovieUploadWizard('queue');
const {
    reservation,
    connectionState,
    transferredBytes,
    uploadError,
    reservationError,
    recoveryError,
} = wizard;
const title = describeTitle(props.item);
const online = useOnline();
const starting = ref(true);
const pauseRequested = ref(false);
const paused = computed(
    () =>
        connectionState.value === 'paused' ||
        (pauseRequested.value && connectionState.value === 'error'),
);
const percentage = computed(() =>
    Math.min(100, Math.floor((transferredBytes.value / title.bytes) * 100)),
);
const busy = computed(
    () => wizard.isPausing.value || wizard.isCancelling.value,
);
const status = computed(() => {
    if (!online.value && starting.value) {
        return 'Waiting for connection';
    }

    if (starting.value) {
        return props.item.uploadUuid
            ? 'Checking progress'
            : wizard.isHashing.value
              ? 'Checking file'
              : 'Reserving storage';
    }

    return connectionLabels[connectionState.value];
});

async function start(): Promise<void> {
    try {
        await wizard.startQueuedMovie(props.item);
    } catch {
        recoveryError.value =
            'Could not check the existing upload. Retry to check again.';
    } finally {
        starting.value = false;
    }
}

onMounted(() => {
    if (online.value) {
        void start();
    } else {
        watch(online, start, { once: true });
    }
});

watchEffect(() => {
    if (starting.value || busy.value || paused.value) {
        return;
    }

    const session = reservation.value;
    const outcome = movieOutcome(session?.status, connectionState.value);

    if (outcome === 'completed' || outcome === 'cancelled') {
        emit('finish', props.item.id, outcome === 'cancelled' ? 1 : 0);
    } else if (outcome === 'expired') {
        emit('fail', props.item.id, {
            message:
                'This upload expired. Add the movie again to start a new upload.',
            canRetry: false,
        });
    } else if (outcome === 'failed') {
        emit('fail', props.item.id, {
            message:
                uploadError.value ||
                reservationError.value ||
                recoveryError.value ||
                'This movie could not be uploaded.',
            uploadUuid: session?.uuid ?? props.item.uploadUuid,
            canRetry:
                session?.status !== 'failed' || !!session.failure?.can_retry,
        });
    }
});

function pause(): void {
    pauseRequested.value = true;
    void wizard.pauseUpload();
}

function resume(): void {
    pauseRequested.value = false;
    wizard.retryUpload();
}

function skip(): void {
    if (
        window.confirm(
            `Skip ${title.name}? Its partial upload will be discarded and the queue will continue.`,
        )
    ) {
        void wizard.cancelReservation();
    }
}
</script>

<template>
    <section
        class="rounded-2xl border bg-card p-4 shadow-sm sm:p-5"
        aria-label="Current movie"
    >
        <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
            <span
                role="status"
                class="inline-flex items-center gap-1.5 rounded-md bg-cyan-500/10 px-2.5 py-1 text-xs font-medium text-cyan-800 dark:text-cyan-300"
            >
                <CloudUpload class="size-4" /> {{ status }}
            </span>
            <div
                v-if="paused || (connectionState === 'offline' && uploadError)"
                class="flex flex-wrap gap-2"
            >
                <Button
                    size="sm"
                    variant="outline"
                    :disabled="busy"
                    @click="skip"
                    ><SkipForward /> Skip movie</Button
                >
                <Button size="sm" :disabled="busy || !online" @click="resume"
                    ><Play /> Resume queue</Button
                >
            </div>
            <Button
                v-else-if="
                    ['uploading', 'retrying', 'offline'].includes(
                        connectionState,
                    )
                "
                size="sm"
                variant="outline"
                :disabled="busy"
                @click="pause"
                ><Pause /> Pause queue</Button
            >
        </div>
        <div class="flex items-center gap-4">
            <img
                v-if="title.poster"
                :src="title.poster"
                alt=""
                class="hidden h-27 w-18 rounded-lg object-cover sm:block"
            />
            <span
                v-else
                class="hidden h-27 w-18 shrink-0 items-center justify-center rounded-lg bg-muted sm:flex"
                ><Film class="size-6 text-muted-foreground"
            /></span>
            <div class="min-w-0 flex-1">
                <div class="flex items-start justify-between gap-3">
                    <h2
                        class="text-lg font-semibold tracking-tight break-words sm:text-xl"
                    >
                        {{ title.name }}
                        <span
                            class="text-sm font-normal text-muted-foreground"
                            >{{ title.year }}</span
                        >
                    </h2>
                    <span class="text-xl font-semibold tabular-nums"
                        >{{ percentage }}%</span
                    >
                </div>
                <p
                    class="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground"
                >
                    <HardDrive class="size-3.5" /> {{ title.disk }} ·
                    <span class="truncate">{{ item.file.name }}</span>
                </p>
                <div
                    class="mt-4 h-2 overflow-hidden rounded-full bg-muted"
                    role="progressbar"
                    aria-label="Movie upload progress"
                    :aria-valuenow="percentage"
                    aria-valuemin="0"
                    aria-valuemax="100"
                >
                    <div
                        class="h-full rounded-full bg-cyan-700 transition-[width] motion-reduce:transition-none dark:bg-cyan-400"
                        :style="{ width: `${percentage}%` }"
                    ></div>
                </div>
                <div
                    class="mt-2 flex flex-wrap justify-between gap-2 text-xs text-muted-foreground tabular-nums"
                >
                    <span
                        >{{ formatBytes(transferredBytes) }} of
                        {{ formatBytes(title.bytes) }}</span
                    >
                    <span v-if="wizard.speedBytesPerSecond.value > 0"
                        >{{ formatSpeed(wizard.speedBytesPerSecond.value) }} ·
                        {{ formatEta(wizard.etaSeconds.value) }} left</span
                    >
                    <span v-else-if="connectionState === 'received'"
                        >Waiting for server validation</span
                    >
                </div>
            </div>
        </div>
        <p
            v-if="uploadError || reservationError"
            class="mt-3 text-sm text-destructive"
            role="alert"
        >
            {{ uploadError || reservationError }}
        </p>
    </section>
</template>

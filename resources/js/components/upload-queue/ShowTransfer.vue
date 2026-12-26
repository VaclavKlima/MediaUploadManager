<script setup lang="ts">
import { LoaderCircle, RotateCcw, SkipForward } from '@lucide/vue';
import { onMounted, watch } from 'vue';
import UploadStep from '@/components/series-upload/UploadStep.vue';
import { Button } from '@/components/ui/button';
import { useSeriesUploadWizard } from '@/composables/useSeriesUploadWizard';
import type { QueuedShow } from '@/lib/uploadQueue';

const props = defineProps<{
    item: QueuedShow;
    fingerprintWindowBytes: number;
}>();
const emit = defineEmits<{
    finish: [id: string, skipped: number];
    resolved: [count: number];
    stopped: [message: string];
}>();
const wizard = useSeriesUploadWizard(props.fingerprintWindowBytes, 'queue');
const { admittedBatch, storageError, fingerprintProgress, uploadError } =
    wizard;

onMounted(() => wizard.startQueuedShow(props.item));
watch(wizard.resolvedCount, (count) => emit('resolved', count));
watch(wizard.currentStep, (step) => {
    if (step === 6) {
        emit('finish', props.item.id, wizard.skippedCount.value);
    }
});
watch([storageError, uploadError], ([storage, upload]) => {
    if (storage || upload) {
        emit('stopped', storage || upload);
    }
});

function skipUnstarted(): void {
    if (
        !admittedBatch.value &&
        window.confirm(
            'Skip this Show and continue? Any reservation already made on the server will remain available on the Show upload page.',
        )
    ) {
        emit('finish', props.item.id, props.item.mappings.length);
    }
}
</script>

<template>
    <div>
        <UploadStep
            v-if="admittedBatch"
            in-queue
            :batch="admittedBatch"
            :items="wizard.queueItems.value"
            :active-item="wizard.activeQueueItem.value"
            :overall-confirmed-bytes="wizard.overallConfirmedBytes.value"
            :resolved-count="wizard.resolvedCount.value"
            :connection-state="wizard.connectionState.value"
            :speed-bytes-per-second="wizard.speedBytesPerSecond.value"
            :eta-seconds="wizard.etaSeconds.value"
            :error-message="uploadError"
            @pause="wizard.pauseUpload"
            @retry-transfer="wizard.retryUpload"
            @retry-validation="wizard.retryValidation"
            @retry-reconciliation="wizard.retryBatchReconciliation"
            @skip="wizard.skipCurrentEpisode"
        />
        <section v-else class="space-y-3 rounded-2xl border p-5">
            <h2 class="text-lg font-semibold">{{ item.series.name }}</h2>
            <template v-if="storageError">
                <p class="text-sm text-destructive" role="alert">
                    {{ storageError }}
                </p>
                <div class="flex flex-wrap gap-2">
                    <Button
                        :disabled="wizard.isAdmitting.value"
                        @click="wizard.prepareBatch(item.diskId)"
                        ><RotateCcw /> Retry batch</Button
                    >
                    <Button
                        variant="outline"
                        :disabled="wizard.isAdmitting.value"
                        @click="skipUnstarted"
                        ><SkipForward /> Skip show</Button
                    >
                </div>
            </template>
            <p
                v-else
                class="flex items-center gap-2 text-sm text-muted-foreground"
                role="status"
            >
                <LoaderCircle class="size-4 motion-safe:animate-spin" />
                <template v-if="wizard.isFingerprinting.value"
                    >Checking files · {{ fingerprintProgress.completed }} of
                    {{ fingerprintProgress.total }}</template
                >
                <template v-else>Reserving storage…</template>
            </p>
        </section>
    </div>
</template>

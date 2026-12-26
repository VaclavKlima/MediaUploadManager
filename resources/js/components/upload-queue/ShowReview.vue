<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import PreparationSteps from '@/components/series-upload/PreparationSteps.vue';
import SourceSelectionStep from '@/components/series-upload/SourceSelectionStep.vue';
import { Button } from '@/components/ui/button';
import { useSeriesUploadWizard } from '@/composables/useSeriesUploadWizard';
import type { QueuedShow } from '@/lib/uploadQueue';

const props = defineProps<{ fingerprintWindowBytes: number }>();
const emit = defineEmits<{ queue: [items: QueuedShow[]] }>();
const wizard = useSeriesUploadWizard(props.fingerprintWindowBytes, 'queue');
const {
    currentStep,
    confirmedSeries,
    storagePreview,
    selectedDiskId,
    reviewedMappings,
} = wizard;
const pane = ref<HTMLElement | null>(null);
const diskId = computed(
    () => storagePreview.value?.series.home_disk_id ?? selectedDiskId.value,
);
const ready = computed(
    () =>
        storagePreview.value?.can_start_batch &&
        !wizard.isStorageLoading.value &&
        storagePreview.value.disks.some(
            (disk) => disk.eligible && disk.id === diskId.value,
        ),
);

watch(
    currentStep,
    () => {
        pane.value?.querySelector('h2')?.focus();
    },
    { flush: 'post' },
);

function queueShow(): void {
    if (
        !ready.value ||
        !confirmedSeries.value ||
        !reviewedMappings.value ||
        !storagePreview.value
    ) {
        return;
    }

    emit('queue', [
        {
            kind: 'show',
            id: crypto.randomUUID(),
            files: wizard.selectedFiles.value,
            series: confirmedSeries.value,
            mappings: reviewedMappings.value,
            preview: storagePreview.value,
            diskId: diskId.value,
        },
    ]);
}
</script>

<template>
    <div class="flex min-h-0 flex-col gap-4">
        <div
            ref="pane"
            class="min-h-0 overflow-y-auto overscroll-contain px-1 pb-1"
        >
            <SourceSelectionStep
                v-if="currentStep === 1"
                in-queue
                :total-selected="wizard.selectedFiles.value.length"
                :blocking-issues="wizard.blockingIssues.value"
                :excluded-issues="wizard.excludedIssues.value"
                @select="wizard.selectSources"
            />
            <PreparationSteps
                v-else
                v-model:search-input="wizard.searchInput.value"
                in-queue
                :wizard="wizard"
                :disk-id="diskId"
                @choose="selectedDiskId = $event"
                @retry="wizard.requestStoragePreview(true)"
            />
        </div>
        <div class="flex flex-wrap justify-end gap-2">
            <Button
                v-if="wizard.canKeepCurrentVideos.value"
                @click="wizard.keepCurrentVideos"
                >Keep current videos</Button
            >
            <Button
                v-if="currentStep > 1"
                variant="outline"
                @click="wizard.goToSource"
                >Change videos</Button
            >
            <Button
                v-if="currentStep === 3"
                variant="outline"
                @click="wizard.changeShow"
                >Change show</Button
            >
            <template v-if="currentStep === 4">
                <Button variant="outline" @click="wizard.returnToReview"
                    >Review episodes</Button
                >
                <Button :disabled="!ready" @click="queueShow"
                    >Queue show</Button
                >
            </template>
        </div>
    </div>
</template>

<script setup lang="ts">
import IdentifyShowStep from '@/components/series-upload/IdentifyShowStep.vue';
import ReviewEpisodesStep from '@/components/series-upload/ReviewEpisodesStep.vue';
import StorageStep from '@/components/series-upload/StorageStep.vue';
import type { useSeriesUploadWizard } from '@/composables/useSeriesUploadWizard';

const searchInput = defineModel<string>('searchInput', { required: true });

defineProps<{
    wizard: ReturnType<typeof useSeriesUploadWizard>;
    inQueue?: boolean;
    diskId?: string;
}>();
defineEmits<{ choose: [diskId: string]; retry: [] }>();
</script>

<template>
    <div class="min-h-full">
        <IdentifyShowStep
            v-if="wizard.currentStep.value === 2"
            v-model:search-input="searchInput"
            :in-queue="inQueue"
            :source-name="wizard.sourceName.value"
            :results="wizard.results.value"
            :selected-series="wizard.selectedSeries.value"
            :parsed-source="wizard.parsedSource.value"
            :category="wizard.category.value"
            :is-looking-up="wizard.isLookingUp.value"
            :is-confirming="wizard.isConfirming.value"
            :lookup-completed="wizard.lookupCompleted.value"
            :error-message="wizard.lookupError.value"
            @search="wizard.runSmartSearch"
            @select="wizard.selectSeries"
            @confirm="wizard.confirmSeries"
            @category="wizard.setCategory"
        />
        <ReviewEpisodesStep
            v-else-if="
                wizard.currentStep.value === 3 && wizard.confirmedSeries.value
            "
            :in-queue="inQueue"
            :series="wizard.confirmedSeries.value"
            :groups="wizard.reviewGroups.value"
            :counts="wizard.reviewCounts.value"
            :ready="wizard.isReviewReady.value"
            :season-hydration-states="wizard.seasonHydrationStates.value"
            :season-hydration-errors="wizard.seasonHydrationErrors.value"
            :preview-bulk-assignment="wizard.previewBulkAssignment"
            @set-season="wizard.setReviewSeason"
            @set-episode="wizard.setReviewEpisode"
            @set-replacement="wizard.setReplacementConfirmed"
            @hydrate-season="wizard.hydrateSeason"
            @apply-bulk="wizard.applyBulkAssignment"
            @continue="wizard.confirmEpisodeReview"
        />
        <StorageStep
            v-else-if="
                wizard.currentStep.value === 4 &&
                wizard.confirmedSeries.value &&
                wizard.reviewConfirmed.value
            "
            :in-queue="inQueue"
            :series="wizard.confirmedSeries.value"
            :preview="wizard.storagePreview.value"
            :selected-disk-id="diskId ?? wizard.selectedDiskId.value"
            :is-loading="wizard.isStorageLoading.value"
            :is-busy="wizard.isAdmitting.value"
            :error-message="wizard.storageError.value"
            :fingerprint-progress="wizard.fingerprintProgress.value"
            @choose="$emit('choose', $event)"
            @retry="$emit('retry')"
        />
    </div>
</template>

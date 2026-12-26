<script setup lang="ts">
import { Film, Tv2 } from '@lucide/vue';
import { formatBytes } from '@/lib/uploadPresentation';
import type { TitleSummary } from '@/lib/uploadQueue';

defineProps<{ title: TitleSummary }>();
</script>

<template>
    <div class="p-3 sm:p-4">
        <div class="flex items-center gap-3">
            <img
                v-if="title.poster"
                :src="title.poster"
                alt=""
                class="h-14 w-10 shrink-0 rounded-md object-cover"
            />
            <span
                v-else
                class="flex h-14 w-10 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground"
            >
                <Tv2 v-if="title.episodes.length" class="size-5" />
                <Film v-else class="size-5" />
            </span>
            <div class="min-w-0 flex-1">
                <p class="text-sm font-semibold break-words">
                    {{ title.name }}
                    <span class="text-xs font-normal text-muted-foreground">{{
                        title.year
                    }}</span>
                </p>
                <p class="mt-1 text-xs text-muted-foreground">
                    {{ title.episodes.length ? 'Show' : 'Movie' }} ·
                    {{ title.disk }} · {{ formatBytes(title.bytes) }}
                </p>
            </div>
            <slot />
        </div>
        <details v-if="title.episodes.length" class="mt-1 pl-13 text-xs">
            <summary class="cursor-pointer font-medium">
                {{ title.episodes.length }}
                {{ title.episodes.length === 1 ? 'episode' : 'episodes' }}
            </summary>
            <ul class="mt-2 max-h-60 divide-y overflow-y-auto">
                <li
                    v-for="episode in title.episodes"
                    :key="episode.id"
                    class="flex justify-between gap-2 py-2"
                >
                    <span>{{ episode.name }}</span><span
                        class="shrink-0 text-muted-foreground"
                        >{{ formatBytes(episode.bytes) }}</span
                    >
                </li>
            </ul>
        </details>
    </div>
</template>

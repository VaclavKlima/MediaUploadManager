import assert from 'node:assert/strict';
import test from 'node:test';
import { nextTick, watch } from 'vue';
import {
    movieOutcome,
    movieReady,
    useUploadQueue,
} from '../../resources/js/lib/uploadQueue.ts';
import type {
    QueuedMovie,
    QueuedShow,
} from '../../resources/js/lib/uploadQueue.ts';

function movie(id: number): QueuedMovie {
    return {
        kind: 'movie',
        id: `movie-${id}`,
        file: new File(['abc'], `${id}.mkv`),
        diskId: 'nas',
        movie: {
            media_item_id: id,
            data: { title: `Movie ${id}` },
        } as QueuedMovie['movie'],
        preview: {
            disks: [],
            directory: `${id}`,
            filename: `${id}.mkv`,
            relative_path: `${id}/${id}.mkv`,
            extension: 'mkv',
            declared_size: 3,
            can_start_new_upload: true,
            can_replace_current_primary: false,
            replaceable: null,
            recommended_disk_id: null,
            fingerprint_window_bytes: 1,
            blockers: [],
        },
        replacementConfirmed: false,
    };
}

function show(id: number, episodeIds: number[]): QueuedShow {
    return {
        kind: 'show',
        id: `batch-${id}`,
        files: episodeIds.map((n) => new File(['ab'], `${n}.mkv`)),
        diskId: 'nas',
        series: {
            id: 1,
            name: 'Show',
            home_disk_id: null,
        } as QueuedShow['series'],
        mappings: [],
        preview: {
            series: { id: 1, name: 'Show', home_disk_id: null },
            recommended_disk_id: 'nas',
            can_start_batch: true,
            disks: [],
            items: episodeIds.map((n) => ({
                series_episode_id: n,
                source_basename: `${n}.mkv`,
                episode_identity: `S01E0${n}`,
                episode_title: `Episode ${n}`,
                target_relative_path: `Show/${n}.mkv`,
                replacement: null,
                declared_size: 2,
            })),
            declared_bytes: episodeIds.length * 2,
        },
    };
}

test('requires a selected eligible disk and explicit confirmation of the exact replacement', () => {
    const item = movie(1);
    assert.equal(movieReady(item), false);
    item.preview.disks.push({
        id: 'nas',
        label: 'NAS',
        eligible: true,
        health: 'healthy',
        status: 'clear',
        total_bytes: 10,
        free_bytes: 10,
        safety_reserve_bytes: 0,
        usable_bytes: 10,
        active_reserved_bytes: 0,
        projected_usable_bytes: 7,
        replacement_method: null,
        reasons: [],
    });
    assert.equal(movieReady({ ...item, diskId: '' }), false);
    assert.equal(movieReady(item), true);
    item.preview.can_start_new_upload = false;
    item.preview.can_replace_current_primary = true;
    assert.equal(movieReady({ ...item, replacementConfirmed: true }), false);
    item.preview.replaceable = {
        id: 1,
        disk: { id: 'nas', label: 'NAS' },
        relative_path: 'old.mkv',
        size_bytes: 3,
        finalized_at: '2025-01-01',
    };
    assert.equal(movieReady(item), false);
    assert.equal(movieReady({ ...item, replacementConfirmed: true }), true);
});

test('neither a finished transfer nor a pause releases a title ahead of server validation', () => {
    assert.equal(movieOutcome('uploading', 'received'), null);
    assert.equal(movieOutcome('processing', 'received'), null);
    assert.equal(movieOutcome('paused', 'paused'), null);
    assert.equal(movieOutcome('uploading', 'retrying'), null);
    assert.equal(movieOutcome('uploading', 'offline'), null);
    assert.equal(movieOutcome('completed', 'received'), 'completed');
    assert.equal(movieOutcome('cancelled', 'cancelled'), 'cancelled');
    assert.equal(movieOutcome('failed', 'error'), 'failed');
    assert.equal(movieOutcome('uploading', 'error'), 'failed');
    assert.equal(movieOutcome('expired', 'ready'), 'expired');
});

test('only changes the active uploader when its current title resolves', async () => {
    const queue = useUploadQueue();
    const started: string[] = [];
    watch(queue.active, (item) => {
        if (item) {
            started.push(item.id);
        }
    });

    queue.enqueue([movie(1), movie(2), movie(3)]);
    await nextTick();
    queue.enqueue([show(1, [1, 2])]);
    queue.move('movie-1', 1);
    queue.remove('movie-1');
    queue.move('movie-2', -1);
    queue.move('batch-1', -1);
    queue.move('movie-2', 1);
    queue.remove('movie-3');
    queue.finish('movie-2', 0);
    await nextTick();

    assert.deepEqual(started, ['movie-1']);
    assert.deepEqual(
        queue.waiting.value.map((item) => item.id),
        ['batch-1', 'movie-2'],
    );
    assert.deepEqual(queue.totals.value, {
        processed: 0,
        titles: 3,
        files: 4,
        bytes: 10,
        skipped: 0,
    });

    queue.finish('movie-1', 0);
    await nextTick();
    queue.finish('movie-1', 0);
    queue.failMovie('batch-1', { message: 'Episode failed', canRetry: true });
    await nextTick();
    assert.deepEqual(started, ['movie-1', 'batch-1']);
    assert.equal(queue.failed.length, 0);
    queue.finish('batch-1', 1);
    await nextTick();
    assert.deepEqual(started, ['movie-1', 'batch-1', 'movie-2']);
    queue.finish('movie-2', 0);
    assert.equal(queue.active.value, undefined);
    assert.equal(queue.finished.length, 3);
    assert.equal(queue.totals.value.skipped, 1);
    assert.ok(
        queue.finished.every(
            (title) => !('file' in title) && !('files' in title),
        ),
    );
});

test('an independent movie failure advances and retries the same session at the end', () => {
    const queue = useUploadQueue();
    const first = movie(1);
    queue.enqueue([first, movie(2)]);
    queue.failMovie(first.id, {
        message: 'Stopped',
        uploadUuid: 'reserved',
        canRetry: true,
    });
    assert.equal(queue.active.value?.id, 'movie-2');
    assert.equal(queue.failed[0].message, 'Stopped');
    queue.retry(first.id);
    queue.retry(first.id);
    assert.equal(queue.failed.length, 0);
    assert.equal(queue.waiting.value.length, 1);
    queue.finish('movie-2', 0);
    const retried = queue.active.value;
    assert.ok(retried?.kind === 'movie');
    assert.equal(retried.uploadUuid, 'reserved');
    assert.equal(retried.file, first.file);
    assert.equal(retried.id, first.id);
    queue.failMovie(first.id, {
        message: 'Cannot retry validation',
        uploadUuid: 'reserved',
        canRetry: false,
    });
    queue.retry(first.id);
    assert.equal(queue.active.value, undefined);
    assert.equal(queue.failed.length, 1);
});

test('rejects duplicate subjects and inconsistent home disks without partially adding titles', () => {
    const queue = useUploadQueue();
    assert.match(queue.enqueue([movie(1), movie(1)])!, /already/);
    assert.equal(queue.active.value, undefined);
    assert.equal(queue.enqueue([movie(1), show(1, [1, 2])]), null);
    assert.match(queue.enqueue([movie(2), movie(1)])!, /already/);
    assert.match(queue.enqueue([show(2, [2, 3])])!, /S01E02/);
    assert.match(
        queue.enqueue([{ ...show(2, [3]), diskId: 'other' }])!,
        /same disk/,
    );
    assert.equal(queue.enqueue([show(2, [3])]), null);
    assert.equal(queue.waiting.value.length, 2);
});

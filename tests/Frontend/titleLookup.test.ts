import assert from 'node:assert/strict';
import test from 'node:test';
import { http } from '@inertiajs/vue3';
import { computed } from 'vue';
import { useTitleLookup } from '../../resources/js/composables/useTitleLookup.ts';

test('title searches send only the current GET parameters and preserve loading state', async (t) => {
    const requests: string[] = [];
    const client = http.getClient();
    const request: typeof client.request = async ({ method, url, data }) => {
        assert.equal(method, 'get');
        assert.equal(data, undefined);
        requests.push(url);

        return { status: 200, headers: {}, data: '{"data":[]}' };
    };
    t.mock.method(client, 'request', request);

    const lookup = useTitleLookup<{ data: unknown[] }>(
        ({ query }) => `/search?${new URLSearchParams(query)}`,
    );
    const loading = computed(() => lookup.processing);

    assert.equal(loading.value, false);
    const first = lookup.search({ query: 'A & B', year: '' });
    assert.equal(loading.value, true);
    assert.deepEqual(await first, { data: [] });
    assert.equal(loading.value, false);

    await lookup.search({ query: 'Život + svět' });
    assert.deepEqual(requests, [
        '/search?query=A+%26+B&year=',
        '/search?query=%C5%BDivot+%2B+sv%C4%9Bt',
    ]);
});

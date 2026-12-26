import { useHttp } from '@inertiajs/vue3';

type TitleSearch = { query: string; year?: string };

export function useTitleLookup<TResponse>(
    url: (options: { query: TitleSearch }) => string,
) {
    // Inertia reserves query() for the HTTP QUERY method. Keep GET parameters in the URL.
    const request = useHttp<Record<string, never>, TResponse>({});

    return {
        get processing() {
            return request.processing;
        },
        cancel: request.cancel,
        search(
            params: TitleSearch,
            options?: Parameters<typeof request.get>[1],
        ) {
            return request.get(url({ query: params }), options);
        },
    };
}

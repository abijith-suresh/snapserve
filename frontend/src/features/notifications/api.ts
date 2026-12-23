import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { ApiError, unwrap } from '@/features/pro/api'
import { api } from '@/shared/api/client'
import type { components } from '@/shared/api/generated/schema'

export type Notification = components['schemas']['Notification']
type NotificationPage = components['schemas']['PageResponseNotification']
type UnreadCount = components['schemas']['UnreadCount']

export const NOTIFICATIONS_PAGE_SIZE = 10

/** How often the unread count is asked for while the tab is visible. */
export const UNREAD_POLL_MS = 30_000

/** Keys include the account, so another account in the same tab never sees this one's news. */
export const notificationKeys = {
  everyone: ['notifications'] as const,
  all: (accountId: string) => ['notifications', accountId] as const,
  list: (accountId: string) => ['notifications', accountId, 'list'] as const,
  unread: (accountId: string) => ['notifications', accountId, 'unread'] as const,
}

/** The unread count, polled while the tab is visible and asked again when it regains focus. */
export function useUnreadCount(accountId: string) {
  return useQuery({
    queryKey: notificationKeys.unread(accountId),
    queryFn: () => unwrap(api.GET('/api/v1/notifications/unread-count')),
    refetchInterval: UNREAD_POLL_MS,
    refetchOnWindowFocus: 'always',
  })
}

export function useNotifications(accountId: string) {
  return useInfiniteQuery({
    queryKey: notificationKeys.list(accountId),
    // Other people cause these, so opening the list always asks again.
    staleTime: 0,
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/v1/notifications', {
          params: { query: { page: pageParam, size: NOTIFICATIONS_PAGE_SIZE } },
        })
      ),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.page + 1 < last.totalPages ? last.page + 1 : undefined),
  })
}

/**
 * Marks one notification, or with no id all of them, read. The list and the badge change at once;
 * the server's answer then settles both, which also undoes the change if it failed.
 */
export function useMarkRead(accountId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id?: string) => {
      // Both answer 204, which has no body for `unwrap` to return.
      const { error, response } = await (id
        ? api.POST('/api/v1/notifications/{notificationId}/read', {
            params: { path: { notificationId: id } },
          })
        : api.POST('/api/v1/notifications/read-all'))
      if (!response.ok) throw new ApiError(response.status, error)
    },
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: notificationKeys.all(accountId) })
      queryClient.setQueryData<InfiniteData<NotificationPage>>(
        notificationKeys.list(accountId),
        (data) =>
          data && {
            ...data,
            pages: data.pages.map((page) => ({
              ...page,
              items: page.items.map((item) =>
                !id || item.id === id ? { ...item, read: true } : item
              ),
            })),
          }
      )
      queryClient.setQueryData<UnreadCount>(
        notificationKeys.unread(accountId),
        (count) => count && { unread: id ? Math.max(0, count.unread - 1) : 0 }
      )
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: notificationKeys.all(accountId) })
    },
  })
}

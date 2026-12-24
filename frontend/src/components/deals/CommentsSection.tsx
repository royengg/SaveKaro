import { useState } from "react";
import { MessageCircle, User } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  useCommentReplies,
  useComments,
  useCreateComment,
} from "@/hooks/useDeals";
import { useAuthStore } from "@/store/authStore";
import { toast } from "sonner";
import { EmptyState } from "@/components/layout/page-kit";
import { InfiniteScrollSentinel } from "@/components/data/InfiniteScrollSentinel";

interface Comment {
  id: string;
  content: string;
  createdAt: string;
  user: {
    id: string;
    name: string | null;
    avatarUrl: string | null;
  };
  replies?: Comment[];
  repliesPagination?: {
    limit: number;
    hasMore: boolean;
  };
}

interface CommentsSectionProps {
  dealId: string;
}

import { formatTimeAgo } from "@/lib/time";

function Avatar({ url, small = false }: { url?: string | null; small?: boolean }) {
  return (
    <span className="comment-avatar" data-size={small ? "sm" : undefined} aria-hidden="true">
      {url ? <img src={url} alt="" /> : <User />}
    </span>
  );
}

function CommentItem({
  comment,
  dealId,
  isReply = false,
}: {
  comment: Comment;
  dealId: string;
  isReply?: boolean;
}) {
  const { isAuthenticated } = useAuthStore();
  const createComment = useCreateComment();
  const [showReplyForm, setShowReplyForm] = useState(false);
  const [replyContent, setReplyContent] = useState("");
  const [shouldLoadAllReplies, setShouldLoadAllReplies] = useState(false);
  const {
    data: loadedReplies,
    isLoading: isLoadingReplies,
    hasNextPage: hasMoreReplyPages,
    fetchNextPage: fetchNextReplyPage,
    isFetchingNextPage: isFetchingNextReplyPage,
  } = useCommentReplies(comment.id, shouldLoadAllReplies);
  const replies = (() => {
    const byId = new Map<string, Comment>();
    comment.replies?.forEach((reply) => byId.set(reply.id, reply));
    (loadedReplies as Comment[] | undefined)?.forEach((reply) =>
      byId.set(reply.id, reply),
    );
    return Array.from(byId.values());
  })();

  const handleReply = async () => {
    if (!replyContent.trim()) return;

    try {
      await createComment.mutateAsync({
        dealId,
        content: replyContent.trim(),
        parentId: comment.id,
      });
      setReplyContent("");
      setShowReplyForm(false);
      toast.success("Reply posted!");
    } catch {
      toast.error("Failed to post reply");
    }
  };

  return (
    <div className={cn("flex gap-3", isReply && "gap-2.5")}>
      <Avatar url={comment.user.avatarUrl} small={isReply} />

      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
          <span className="font-medium">{comment.user.name || "Anonymous"}</span>
          <span className="text-xs text-muted-foreground">{formatTimeAgo(comment.createdAt)}</span>
        </p>
        <p className="mt-0.5 whitespace-pre-wrap text-sm leading-relaxed [overflow-wrap:anywhere]">{comment.content}</p>

        {!isReply && isAuthenticated ? (
          <button
            type="button"
            className="comment-reply"
            aria-expanded={showReplyForm}
            onClick={() => setShowReplyForm(!showReplyForm)}
          >
            Reply
          </button>
        ) : null}

        {showReplyForm ? (
          <div className="mt-2">
            <textarea
              autoFocus
              aria-label="Your reply"
              placeholder="Write a reply..."
              value={replyContent}
              onChange={(e) => setReplyContent(e.target.value)}
              rows={2}
              className="page-field min-h-[72px]!"
            />
            <div className="mt-2 flex justify-end gap-2">
              <button type="button" className="comment-reply mt-0! px-3!" onClick={() => setShowReplyForm(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="deal-action"
                onClick={handleReply}
                disabled={!replyContent.trim() || createComment.isPending}
              >
                {createComment.isPending ? "Posting..." : "Reply"}
              </button>
            </div>
          </div>
        ) : null}

        {/* Replies */}
        {replies.length > 0 && (
          <div className="mt-4 space-y-4">
            {replies.map((reply) => (
              <CommentItem
                key={reply.id}
                comment={reply}
                dealId={dealId}
                isReply
              />
            ))}
          </div>
        )}
        <InfiniteScrollSentinel
          hasNextPage={shouldLoadAllReplies
            ? Boolean(hasMoreReplyPages)
            : Boolean(comment.repliesPagination?.hasMore)}
          isFetching={isLoadingReplies || isFetchingNextReplyPage}
          onLoadMore={() => {
            if (!shouldLoadAllReplies) setShouldLoadAllReplies(true);
            else void fetchNextReplyPage();
          }}
        />
      </div>
    </div>
  );
}

export default function CommentsSection({ dealId }: CommentsSectionProps) {
  const {
    data: comments,
    isLoading,
    isError,
    refetch,
    isFetching,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
    total,
  } = useComments(dealId);
  const { isAuthenticated, user } = useAuthStore();
  const createComment = useCreateComment();
  const [newComment, setNewComment] = useState("");

  const handleSubmit = async () => {
    if (!newComment.trim()) return;

    try {
      await createComment.mutateAsync({
        dealId,
        content: newComment.trim(),
      });
      setNewComment("");
      toast.success("Comment posted!");
    } catch {
      toast.error("Failed to post comment");
    }
  };

  const commentsList = (comments as Comment[]) || [];

  return (
    <>
      <h2 className="mb-4 flex items-center gap-2 text-base font-semibold tracking-[-0.015em]">
        Comments
        {total ? <span className="page-chip">{total}</span> : null}
      </h2>

      {isAuthenticated ? (
        <div className="mb-6 flex gap-3">
          <Avatar url={user?.avatarUrl} />
          <div className="min-w-0 flex-1">
            <textarea
              aria-label="Your comment"
              placeholder="Add a comment"
              value={newComment}
              onChange={(e) => setNewComment(e.target.value)}
              rows={2}
              className="page-field min-h-[72px]!"
            />
            {newComment.trim() ? (
              <div className="mt-2 flex justify-end">
                <button type="button" className="deal-action" onClick={handleSubmit} disabled={createComment.isPending}>
                  {createComment.isPending ? "Posting..." : "Post comment"}
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : (
        <p className="mb-6 rounded-xl bg-secondary px-4 py-3 text-sm text-muted-foreground">
          Sign in to join the discussion
        </p>
      )}

      {isLoading ? (
        <div className="flex gap-3" aria-busy="true" aria-label="Loading comments">
          <Skeleton className="h-9 w-9 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-4 w-4/5" />
          </div>
        </div>
      ) : isError ? (
        <EmptyState
          className="py-4!"
          role="alert"
          icon={MessageCircle}
          title="Couldn't load comments"
          action={
            <button type="button" className="deal-action" disabled={isFetching} onClick={() => void refetch()}>
              {isFetching ? "Retrying…" : "Retry"}
            </button>
          }
        />
      ) : commentsList.length === 0 ? (
        <EmptyState className="py-4!" icon={MessageCircle} accent="trending" title="No comments yet" />
      ) : (
        <div className="space-y-6">
          {commentsList.map((comment) => (
            <CommentItem key={comment.id} comment={comment} dealId={dealId} />
          ))}
          <InfiniteScrollSentinel
            hasNextPage={Boolean(hasNextPage)}
            isFetching={isFetchingNextPage}
            onLoadMore={() => void fetchNextPage()}
          />
        </div>
      )}
    </>
  );
}

import { ArrowBigUp, Bookmark, Share2, ShoppingCart } from "lucide-react";

interface DealActionButtonsProps {
  upvoteCount: number;
  userUpvote: number | null | undefined;
  isSaved: boolean;
  isInCart: boolean;
  onVote: () => void;
  onSave: () => void;
  onCartToggle: () => void;
  onShare: () => void;
}

export function DealActionButtons({
  upvoteCount,
  userUpvote,
  isSaved,
  isInCart,
  onVote,
  onSave,
  onCartToggle,
  onShare,
}: DealActionButtonsProps) {
  const isVoted = userUpvote === 1;

  return (
    <div className="deal-tools">
      <button
        type="button"
        className="deal-tool"
        data-active={isVoted || undefined}
        onClick={onVote}
        title={isVoted ? "Remove vote" : "Upvote deal"}
        aria-label={`${isVoted ? "Remove vote" : "Upvote deal"}, ${upvoteCount} votes`}
      >
        <ArrowBigUp data-fill />
        {upvoteCount}
      </button>
      <button
        type="button"
        className="deal-tool"
        data-active={isSaved || undefined}
        onClick={onSave}
        title={isSaved ? "Unsave deal" : "Save deal"}
        aria-label={isSaved ? "Saved, unsave deal" : "Save deal"}
      >
        <Bookmark data-fill />
        {isSaved ? "Saved" : "Save"}
      </button>
      <button
        type="button"
        className="deal-tool"
        data-active={isInCart || undefined}
        onClick={onCartToggle}
        title={isInCart ? "Remove from cart" : "Add to cart"}
        aria-label={isInCart ? "In cart, remove from cart" : "Add to cart"}
      >
        <ShoppingCart />
        {isInCart ? "In cart" : "Add"}
      </button>
      <button type="button" className="deal-tool" onClick={onShare} title="Share deal" aria-label="Share deal">
        <Share2 />
        Share
      </button>
    </div>
  );
}

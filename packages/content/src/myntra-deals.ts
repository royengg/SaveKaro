export interface MyntraOffer {
  id: string;
  title: string;
  price: string | null;
  merchantUrl: string;
  imageUrl: string | null;
  postedAt: string;
}

export const MYNTRA_OFFERS_SLOT = "public-myntra-offers";
export const MYNTRA_OFFERS_DATA = "public-myntra-offers-data";

function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

const postedDate = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeZone: "Asia/Kolkata",
});

// Shared by the web page and the initial HTML response.
export function renderMyntraOffers(offers: MyntraOffer[]) {
  if (offers.length === 0) {
    return '<p class="myntra-offer-message">There are no Myntra deals listed right now. Check back for new offers.</p>';
  }
  return '<ul class="myntra-offer-grid">' + offers.map((offer) => {
    const title = escapeHtml(offer.title);
    const image = offer.imageUrl
      ? `<img src="${escapeHtml(offer.imageUrl)}" alt="" loading="lazy" width="72" height="72">`
      : "";
    return `<li class="myntra-offer">
      <div class="myntra-offer-details">
        ${image}
        <div>
          <h3><a href="/deal/${encodeURIComponent(offer.id)}">${title}</a></h3>
          <p class="${offer.price ? "myntra-offer-price" : "myntra-offer-price myntra-offer-unpriced"}">${offer.price ? escapeHtml(offer.price) : "Price on Myntra"}</p>
        </div>
      </div>
      <div class="myntra-offer-footer">
        <p class="myntra-offer-date">Posted <time datetime="${escapeHtml(offer.postedAt)}">${postedDate.format(new Date(offer.postedAt))}</time></p>
        <a class="myntra-merchant-link" href="${escapeHtml(offer.merchantUrl)}" rel="sponsored nofollow" aria-label="View on Myntra for ${title}">View on Myntra <span aria-hidden="true">↗</span></a>
      </div>
    </li>`;
  }).join("") + '</ul>';
}

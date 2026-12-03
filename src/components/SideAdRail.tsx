import Image from "next/image";
import { SIDE_ADS, type Ad } from "../data/ads";

function isExternalHref(href: string) {
  return /^https?:\/\//i.test(href);
}

function AdCard({ ad }: { ad: Ad }) {
  return (
    <article className="side-ad-card">
      <div className="side-ad-card__media">
        <Image
          src={ad.image}
          alt={ad.alt}
          fill
          sizes="(min-width: 1024px) 16rem, 16rem"
          unoptimized
          className="side-ad-card__image"
        />
        <span className="side-ad-badge">{ad.sponsoredLabel}</span>
      </div>
      <div className="side-ad-card__body">
        <p className="side-ad-card__brand">{ad.brand}</p>
        <h3 className="side-ad-card__title">{ad.title}</h3>
        <p className="side-ad-card__desc">{ad.description}</p>
        <span className="side-ad-card__cta">{ad.ctaLabel}</span>
      </div>
    </article>
  );
}

export function SideAdRail() {
  return (
    <div className="side-ad-rail">
      {SIDE_ADS.map((ad) =>
        ad.href ? (
          <a
            key={ad.id}
            href={ad.href}
            className="side-ad-item"
            target={isExternalHref(ad.href) ? "_blank" : undefined}
            rel={isExternalHref(ad.href) ? "sponsored noopener noreferrer" : undefined}
          >
            <AdCard ad={ad} />
          </a>
        ) : (
          <div key={ad.id} className="side-ad-item">
            <AdCard ad={ad} />
          </div>
        ),
      )}
    </div>
  );
}

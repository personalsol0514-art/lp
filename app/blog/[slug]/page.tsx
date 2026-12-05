import { blogNextStep } from "../../../lib/blog-categories";
import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { blogPosts, getBlogPost } from "../../../lib/blog-posts";
import { Header } from "../../../components/Header";
import {
  absoluteUrl,
  businessAddress,
  businessDescription,
  businessImage,
  businessLogo,
  businessName,
  siteName,
  siteUrl,
} from "../../../lib/site";

type BlogPostPageProps = {
  params: Promise<{
    slug: string;
  }>;
};

export function generateStaticParams() {
  return blogPosts.map((post) => ({
    slug: post.slug,
  }));
}

export async function generateMetadata({
  params,
}: BlogPostPageProps): Promise<Metadata> {
  const { slug } = await params;
  const post = getBlogPost(slug);

  if (!post) {
    return {};
  }

  const url = absoluteUrl(`/blog/${post.slug}`);
  const image = absoluteUrl(post.image);

  return {
    title: `${post.title}｜岡崎市のパーソナルジム ${siteName}ブログ`,
    description: post.excerpt,
    keywords: [
      post.category,
      "岡崎市 パーソナルジム",
      "岡崎 パーソナルトレーニング",
      "岡崎 ダイエット",
      "岡崎 姿勢改善",
      "完全個室 パーソナルジム",
    ],
    alternates: {
      canonical: url,
    },
    openGraph: {
      title: post.title,
      description: post.excerpt,
      type: "article",
      url,
      siteName,
      locale: "ja_JP",
      publishedTime: post.publishedAt,
      images: [
        {
          url: image,
          alt: post.title,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: post.title,
      description: post.excerpt,
      images: [image],
    },
  };
}

export default async function BlogPostPage({ params }: BlogPostPageProps) {
  const { slug } = await params;
  const post = getBlogPost(slug);

  if (!post) {
    notFound();
  }

  const articleUrl = absoluteUrl(`/blog/${post.slug}`);
  const articleImage = absoluteUrl(post.image);
  const articleJsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BlogPosting",
        "@id": `${articleUrl}#article`,
        headline: post.title,
        description: post.excerpt,
        image: [articleImage],
        datePublished: post.publishedAt,
        dateModified: post.publishedAt,
        inLanguage: "ja",
        articleSection: post.category,
        author: {
          "@id": `${siteUrl}/#organization`,
        },
        publisher: {
          "@id": `${siteUrl}/#organization`,
        },
        mainEntityOfPage: articleUrl,
      },
      {
        "@type": "Organization",
        "@id": `${siteUrl}/#organization`,
        name: businessName,
        url: siteUrl,
        logo: businessLogo,
        image: businessImage,
        description: businessDescription,
        address: {
          "@type": "PostalAddress",
          ...businessAddress,
        },
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${articleUrl}#breadcrumb`,
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: "ホーム",
            item: siteUrl,
          },
          {
            "@type": "ListItem",
            position: 2,
            name: "ブログ",
            item: absoluteUrl("/blog"),
          },
          {
            "@type": "ListItem",
            position: 3,
            name: post.title,
            item: articleUrl,
          },
        ],
      },
    ],
  };

  const localBusinessJsonLd = {
    "@context": "https://schema.org",
    "@type": "ExerciseGym",
    "@id": `${siteUrl}/#localbusiness`,
    name: businessName,
    url: siteUrl,
    image: businessImage,
    description: businessDescription,
    address: {
      "@type": "PostalAddress",
      ...businessAddress,
    },
  };

  const nextStep = blogNextStep(post);
  const relatedPosts = blogPosts
    .filter((item) => item.slug !== post.slug)
    .sort((a, b) => Number(b.category === post.category) - Number(a.category === post.category))
    .slice(0, 2);
  const tableOfContents = post.sections.map((section, index) => ({
    id: `section-${index + 1}`,
    heading: section.heading,
  }));

  return (
    <main className="bg-white text-[#3A342F]">
      <link rel="stylesheet" href="/blog-editorial.css" />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(articleJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(localBusinessJsonLd) }}
      />

      <Header position="sticky" />

      <article>
        <div className="mx-auto max-w-6xl px-5 pt-6 sm:px-8">
          <a href="/blog" className="text-sm font-bold text-[#536843]">← ブログ一覧へ</a>
          <div className="nf-cover">
            <div className="nf-cover-copy">
              <div className="nf-kicker">{post.category}<time dateTime={post.publishedAt}>{post.date}</time></div>
              <h1>{post.title}</h1>
              <p>{post.excerpt}</p>
            </div>
            <Image className="nf-cover-image" src={post.image} width={960} height={640} alt="" priority />
          </div>
        </div>
        <section className="px-5 pb-12 sm:px-8 sm:pb-16">
          <div className="mx-auto max-w-3xl">
            <nav
              aria-label="目次"
              className="mb-10 border-y border-[#e1e6de] py-6"
            >
              <p className="text-sm font-black text-[#3d5547]">目次</p>
              <ol className="mt-4 grid gap-3">
                {tableOfContents.map((item, index) => (
                  <li key={item.id}>
                    <a
                      href={`#${item.id}`}
                      className="group grid grid-cols-[2.25rem_1fr] items-start gap-2 text-sm font-bold leading-relaxed text-[#4f5a53] transition hover:text-[#5f826a] sm:text-base"
                    >
                      <span className="font-black text-[#779d82] transition group-hover:text-[#5f826a]">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <span>{item.heading}</span>
                    </a>
                  </li>
                ))}
              </ol>
            </nav>

            <div className="nf-prose space-y-12 py-4 sm:py-6">
              {post.sections.map((section, index) => (
                <section key={section.heading} id={`section-${index + 1}`} className="scroll-mt-24">
                  <h2 className="border-l-4 border-[#5f826a] pl-4 text-[1.45rem] font-black leading-tight text-[#3d5547] sm:text-[1.8rem]">
                    {section.heading}
                  </h2>
                  {section.figure && (
                    <figure>
                      <img src={section.figure.src} alt="" loading="lazy" />
                      <figcaption>{section.figure.caption}</figcaption>
                    </figure>
                  )}
                  <div className="mt-5 space-y-4">
                    {section.body.map((paragraph) => (
                      <p
                        key={paragraph}
                        className="text-[0.98rem] font-medium leading-[2.05] text-[#4f5a53] sm:text-[1.05rem]"
                      >
                        {paragraph}
                      </p>
                    ))}
                  </div>
                </section>
              ))}
            </div>

            <aside className="nf-next">
              <h2 className="text-xl font-black">{nextStep.title}</h2>
              <p className="my-3">{nextStep.text}</p>
              <a href={nextStep.href} data-event-label="blog_article_body_reserve" className="inline-block rounded-full bg-[#495C39] px-5 py-3 font-bold text-white">{nextStep.label} →</a>
              {post.category === "悩み改善" && <a href="/blog#visit" className="ml-4 inline-block py-3 underline">店舗で相談できることを見る</a>}
              {nextStep.href === "/reserve" && <a href="/price" className="ml-4 inline-block py-3 underline">入会後の料金を見る</a>}
            </aside>
            <section className="mt-14 border-t border-[#EADCCF] pt-8">
              <p className="text-xs font-black uppercase tracking-[0.2em] text-[#E86F23]">
                Author
              </p>
              <h2 className="mt-3 text-xl font-black text-[#3d5547]">
                {businessName}
              </h2>
              <p className="mt-3 text-sm font-medium leading-[1.9] text-[#4f5a53] sm:text-base">
                {businessDescription}
              </p>
              <dl className="mt-5 grid gap-2 text-sm font-bold text-[#5f6862]">
                <div className="grid gap-1 sm:grid-cols-[5rem_1fr]">
                  <dt className="text-[#779d82]">所在地</dt>
                  <dd>
                    〒{businessAddress.postalCode} {businessAddress.addressRegion}
                    {businessAddress.addressLocality}
                    {businessAddress.streetAddress}
                  </dd>
                </div>
                <div className="grid gap-1 sm:grid-cols-[5rem_1fr]">
                  <dt className="text-[#779d82]">特徴</dt>
                  <dd>完全個室・マンツーマン指導・ダイエット/姿勢改善サポート</dd>
                </div>
              </dl>
            </section>


          </div>
        </section>
      </article>

      <section className="bg-[#f6f8f3] px-5 py-12 sm:px-8 sm:py-16">
        <div className="mx-auto max-w-5xl">
          <p className="text-xs font-black uppercase tracking-[0.2em] text-[#5f826a]">
            Related Posts
          </p>
          <h2 className="text-[1.6rem] font-black text-[#3d5547]">
            関連記事
          </h2>
          <div className="mt-7 grid gap-5 sm:grid-cols-2">
            {relatedPosts.map((item) => (
              <a
                key={item.slug}
                href={`/blog/${item.slug}`}
                className="group overflow-hidden rounded-2xl border border-[#e1e6de] bg-white shadow-[0_12px_34px_rgba(61,85,71,0.07)] transition hover:-translate-y-1"
              >
                <div className="relative aspect-[16/9] bg-[#f0f3ed]">
                  <Image
                    src={item.image}
                    alt={item.title}
                    fill
                    className="object-cover transition duration-500 group-hover:scale-105"
                    sizes="(max-width: 768px) 100vw, 50vw"
                  />
                </div>
                <div className="p-5">
                  <p className="text-xs font-black text-[#779d82]">
                    {item.date} / {item.category}
                  </p>
                  <h3 className="mt-3 text-lg font-black leading-snug">
                    {item.title}
                  </h3>
                </div>
              </a>
            ))}
          </div>
          <a
            href="/blog"
            className="mt-7 inline-flex text-sm font-black text-[#5f826a] transition hover:text-[#3d5547]"
          >
            ブログ一覧を見る
          </a>
        </div>
      </section>

      <footer className="bg-[#3d5547] px-5 py-10 text-white sm:px-8">
        <div className="mx-auto grid max-w-5xl gap-7">
          <div>
            <a href="/" className="leading-none">
              <span className="block text-[1.05rem] font-black tracking-[0.08em]">
                NATURAL FITNESS
              </span>
              <span className="mt-1 block text-[0.5rem] font-black uppercase tracking-[0.22em] text-[#c9d8cc]">
                Private Personal Gym
              </span>
            </a>
            <p className="mt-4 max-w-2xl text-sm font-semibold leading-[1.9] text-white/75">
              {businessDescription}
            </p>
          </div>
          <nav
            aria-label="フッターナビゲーション"
            className="flex flex-wrap gap-x-6 gap-y-3 text-sm font-black"
          >
            <a href="/" className="transition hover:text-[#c9d8cc]">
              トップ
            </a>
            <a href="/blog" className="transition hover:text-[#c9d8cc]">
              ブログ
            </a>
            <a href="/price" className="transition hover:text-[#c9d8cc]">
              料金
            </a>
            <a
              href="/reserve"
              data-event-label="blog_article_footer_reserve"
              className="transition hover:text-[#c9d8cc]"
            >
              体験予約
            </a>
            <a href="/#access" className="transition hover:text-[#c9d8cc]">
              アクセス
            </a>
          </nav>
          <p className="text-xs font-medium text-white/55">© NATURAL FITNESS</p>
        </div>
      </footer>
    </main>
  );
}

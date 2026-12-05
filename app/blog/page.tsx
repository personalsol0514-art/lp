import type { Metadata } from "next";
import BlogIndexClient from "../../components/BlogIndexClient";
import { blogPosts } from "../../lib/blog-posts";
import { absoluteUrl, siteName } from "../../lib/site";
import { Header } from "../../components/Header";

const title = "ブログ｜岡崎市のパーソナルジム NATURAL FITNESS";
const description =
  "岡崎市本町通の完全個室パーソナルジムNATURAL FITNESSのブログ。ダイエット、姿勢改善、脚やせ、運動初心者向けの情報を発信します。";

export const metadata: Metadata = {
  title,
  description,
  alternates: {
    canonical: "https://natural-fitness-gym.jp/blog",
  },
  openGraph: {
    title,
    description,
    type: "website",
    url: "https://natural-fitness-gym.jp/blog",
    siteName,
    locale: "ja_JP",
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
  },
};

export default function BlogPage() {
  const itemListJsonLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "NATURAL FITNESS ブログ記事一覧",
    itemListElement: blogPosts.map((post, index) => ({
      "@type": "ListItem",
      position: index + 1,
      url: absoluteUrl(`/blog/${post.slug}`),
      name: post.title,
    })),
  };

  return (
    <main className="bg-[#FFFDF8] text-[#3A342F]">
      <link rel="stylesheet" href="/blog-editorial.css" />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(itemListJsonLd) }}
      />
      <Header position="sticky" />

      <section className="px-5 pb-14 pt-1 sm:px-8 sm:pb-20">
        <div className="mx-auto max-w-[1080px]">
          <div className="pt-10 text-center sm:pt-16">
            <h1 className="text-2xl font-bold tracking-wide text-[#3A342F] sm:text-4xl">NATURAL FITNESS ブログ</h1>
          </div>
          <BlogIndexClient initialPosts={blogPosts} />
        </div>
      </section>
    </main>
  );
}

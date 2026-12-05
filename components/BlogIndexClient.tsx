"use client";

import { blogCategories, blogCategory } from "../lib/blog-categories";
import Image from "next/image";
import { useEffect, useState } from "react";
import type { BlogPost } from "../lib/blog-posts";

type ApiPost = Pick<
  BlogPost,
  "slug" | "date" | "publishedAt" | "category" | "title" | "excerpt" | "image"
> & {
  content?: string;
  status?: "draft" | "published";
};

type BlogIndexClientProps = {
  initialPosts: ApiPost[];
};

export default function BlogIndexClient({ initialPosts }: BlogIndexClientProps) {
  const [posts, setPosts] = useState<ApiPost[]>(initialPosts);

  useEffect(() => {
    let ignore = false;

    fetch("/api/blog")
      .then((response) => {
        if (!response.ok) {
          throw new Error("ブログAPIの取得に失敗しました。");
        }
        return response.json() as Promise<{ posts?: ApiPost[] }>;
      })
      .then((data) => {
        if (!ignore && Array.isArray(data.posts)) {
          setPosts(data.posts);
        }
      })
      .catch((error) => {
        console.warn(error);
      });

    return () => {
      ignore = true;
    };
  }, []);

  const [filter, setFilter] = useState("all");
  useEffect(() => {
    const update = () => setFilter(window.location.hash.slice(1) || "all");
    update();
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);

  return (
    <div className="mt-8">
      <nav aria-label="記事の分類" className="flex justify-center gap-4 border-b border-[#DCD6C9] sm:gap-10">
        {[["all", "すべて"], ["visit", "来店きっかけ"], ["tips", "悩み改善"]].map(([key, label]) => (
          <a key={key} href={`#${key}`} aria-current={filter === key ? "true" : undefined}
            className={`border-b-[3px] px-2 py-3 text-sm font-bold sm:px-5 sm:text-base ${filter === key ? "border-[#678254] text-[#415434]" : "border-transparent text-[#6D6258] hover:border-[#C8D3BB]"}`}>
            {label}
          </a>
        ))}
      </nav>
      {blogCategories.map((category) => {
        const visit = category === "来店きっかけ";
        if (filter === (visit ? "tips" : "visit")) return null;
        const articles = posts.filter((post) => blogCategory(post.category, post.slug) === category);
        return (
          <section key={category} className="mt-12 sm:mt-16">
            <div className="mb-5 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <h2 className="text-2xl font-bold text-[#536C44] sm:text-3xl">{category}</h2>
              <span className="text-sm text-[#665E56]">{articles.length}件</span>
            </div>
            <p className="mb-5 text-sm text-[#695D52]">{visit ? "姿勢を見てもらいたい方、初めてのジムに不安がある方へ。" : "自宅で試せる運動や食事の工夫を紹介します。"}</p>
            {articles.length === 0 && <p className="mt-5">記事を準備しています。</p>}
            <ul className="divide-y divide-[#E3DED4] border-y border-[#E3DED4]">
              {articles.map((post) => (
                <li key={post.slug}>
                  <a href={`/blog/${post.slug}`} className="group grid grid-cols-[minmax(90px,30%)_1fr] items-center gap-4 py-5 sm:grid-cols-[minmax(180px,32%)_1fr] sm:gap-9 sm:py-7">
                    <div className="relative aspect-[4/3] overflow-hidden rounded bg-[#F5F0E5] sm:aspect-[16/9]">
                      <Image src={post.image || "/gallery-studio-interior.png"} onError={(e) => {
                const img = e.currentTarget;
                if (img.dataset.fallback) return;
                img.dataset.fallback = "1";
                img.srcset = "";
                img.src = "/gallery-studio-interior.png";
              }} alt="" fill className="object-cover" sizes="(max-width: 640px) 30vw, 340px" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-base font-bold leading-relaxed group-hover:underline sm:text-xl">{post.title}</h3>
                      <time dateTime={post.publishedAt} className="mt-2 block text-xs text-[#71665B] sm:text-sm">{post.date}</time>
                      <p className="mt-3 hidden text-sm leading-relaxed text-[#695D52] sm:block">{post.excerpt}</p>
                    </div>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <aside className="mt-14 rounded-2xl bg-[#EFF3E7] p-7 sm:p-10">
        <h2 className="text-2xl font-black">岡崎で、姿勢や運動の相談をしたい方へ</h2>
        <p className="my-4">岡崎市本町通の完全個室で、姿勢チェックと体験トレーニングを行います。初回0円・約60分。体験のみでもご利用いただけます。</p>
        <a href="/reserve" data-event-label="blog_index_body_reserve" className="inline-flex rounded-full bg-[#A74917] px-6 py-3 font-bold text-white">初回体験の空き枠を見る →</a>
      </aside>
    </div>
  );
}

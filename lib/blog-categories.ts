export const blogCategories = ["来店きっかけ", "悩み改善"] as const;
export type BlogCategory = (typeof blogCategories)[number];

export function blogCategory(category: string, slug: string): BlogCategory {
  if (category === "来店きっかけ" || category === "悩み改善") return category;
  // Classify older posts when read, without rewriting published content.
  if (["beginner-personal-gym", "posture-check", "workout-motivation-maintenance-tips", "okazakishi-personal-gym", "stoop-posture-neglect-effects"].includes(slug)) {
    return "来店きっかけ";
  }
  return "悩み改善";
}

export function blogNextStep(post: { slug: string; title: string; category: string }) {
  if (blogCategory(post.category, post.slug) === "悩み改善") {
    if (/食事|プロテイン|ダイエット/.test(post.title) && post.slug !== "diet-rebound-habits") {
      return { title: "日々の食事に取り入れたい方へ", text: "食事・運動・睡眠を続けやすくする工夫を紹介します。", href: "/blog#tips", label: "食事と運動の関連記事を探す" };
    }
    return { title: "次に読む記事を探す", text: "食事や運動のヒントを、日々の生活に取り入れてみませんか。", href: "/blog#tips", label: "悩み改善の記事を見る" };
  }
  if (/姿勢|猫背|反り腰|巻き肩/.test(post.title)) {
    return { title: "自分の姿勢も見てもらいたい方へ", text: "岡崎市本町通のスタジオで、立ち姿としゃがむ動きを一緒に確認します。", href: "/posture", label: "体験で姿勢のどこを見るか確認する" };
  }
  if (/続か|モチベーション/.test(post.title)) {
    return { title: "一人では運動が続かなかった方へ", text: "運動経験と生活リズムを伺い、無理なく始められる通い方をご案内します。", href: "/beginner", label: "初心者向けのサポートを見る" };
  }
  return { title: "岡崎で体験してみたい方へ", text: "初回は0円・約60分。体験だけでもご利用いただけます。", href: "/reserve", label: "初回体験の空き枠を見る" };
}

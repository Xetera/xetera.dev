import { defineCollection, type ImageFunction } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "zod";

const blogSchema = ({ image }: { image: ImageFunction }) => {
	return z.object({
		title: z.string(),
		date: z.coerce.date(),
		description: z.string(),
		tags: z.array(z.string()),
		draft: z.boolean().default(false),
		icon: z.string().optional(),
		banner: image().optional(),
		ogImage: image().optional(),
		imageTop: z
			.object({
				src: z.string(),
			})
			.optional(),
		seo: z.object({ description: z.string().optional(), headline: z.string().optional() }).and(z.record(z.string(), z.unknown())).optional(),
	});
};

export type BlogSchema = z.infer<ReturnType<typeof blogSchema>>;

const blogCollection = defineCollection({
	loader: glob({ pattern: "**/[^_]*.{md,mdx}", base: "./src/content/blog" }),
	schema: ({ image }) => blogSchema({ image }),
});

const shortsCollection = defineCollection({
	loader: glob({ pattern: "**/[^_]*.{md,mdx}", base: "./src/content/shorts" }),
	schema: z.object({
		title: z.string(),
		date: z.coerce.date(),
		draft: z.boolean().default(false),
	}),
});

export const collections = {
	blog: blogCollection,
	shorts: shortsCollection,
};

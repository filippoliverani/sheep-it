import { defineConfig } from "cf/config";

// The custom domain is the only address: a workers.dev copy would be a second site for search engines to index.
export default defineConfig({
	worker: {
		name: "sheep-it",
		compatibilityDate: "2026-12-18",
		domains: ["sheep-it.filippoliverani.com"],
		workersDev: false,
		previewUrls: false,
	},
});

"use strict";

const Module = require("module");
const path = require("path");
const expect = require("chai").expect;

const BASE_AM = "https://am.test/";
const BASE_DGV = "https://dgv.test/";
const CT = {
	projects: "ct-projects",
	ringparken: "ct-ringparken",
	topvisions: "ct-topvisions",
	visions: "ct-visions",
	about: "ct-about",
	archeologie: "ct-archeologie",
	beleidsplan: "ct-beleidsplan",
	campagne: "ct-campagne",
	locatie: "ct-locatie",
	publicaties: "ct-publicaties",
	restauratieproject: "ct-restauratieproject",
	stadsbouwmeester: "ct-stadsbouwmeester"
};

const stubbed = {};
let originalLoad;
let queries;
let xml;

const item = (slug) => ({
	meta: { slug: { nl: slug }, lastModified: "2026-01-01T00:00:00.000Z" },
	fields: { participation: [] }
});

// note: the content of the WCM host app, by content type id and by slug
const contentByCT = {
	[CT.projects]: [item("project-a")],
	[CT.ringparken]: [item("ringpark-a")],
	[CT.visions]: [item("vision-a")],
	[CT.about]: [item("about-a")],
	[CT.archeologie]: [item("archeologie-a")],
	[CT.beleidsplan]: [item("beleidsplan-a")],
	[CT.campagne]: [item("campagne-a")],
	[CT.locatie]: [item("locatie-a")],
	[CT.publicaties]: [item("publicatie-a")],
	[CT.restauratieproject]: [item("restauratieproject-a")],
	[CT.stadsbouwmeester]: [item("stadsbouwmeester-a")]
};
const contentBySlug = {
	"home": item("home"),
	"participation-overview": item("participation-overview"),
	"visions-overview": item("visions-overview"),
	"contact": item("contact"),
	"archeologie-monumenten": item("archeologie-monumenten")
};

const query = (result) => ({ lean: () => ({ exec: () => Promise.resolve(result) }) });

const contentModel = {
	find: (filter) => {
		queries.push(filter);

		if (!filter["meta.contentType"]) {
			return query([]);
		}

		return query(filter["meta.contentType"].$in.reduce((acc, ct) => acc.concat(contentByCT[ct] || []), []));
	},
	findOne: (filter) => query(contentBySlug[filter["meta.slug.nl"]] || null)
};

const gridFS = {
	writeStreamToGridFS: (meta, stream) => new Promise((resolve) => {
		let data = "";

		stream.on("data", (chunk) => { data += chunk; });
		stream.on("end", () => {
			xml = data;
			resolve({ _id: "sitemap-id" });
		});
	}),
	getMetaData: (filter, cb) => cb(null, []),
	remove: () => {}
};

const cache = { set: (key, id, cb) => cb(null) };

const variables = {
	baseAmURL: BASE_AM,
	baseDgvURL: BASE_DGV,
	languages: "nl",
	ctIds: { variables: CT }
};

const findQuery = (ct) => queries.find((filter) => filter["meta.contentType"] && filter["meta.contentType"].$in.indexOf(ct) !== -1);

const generate = (context) => {
	const generatorPath = require.resolve("../../../app/helpers/sitemapGenerator");

	delete require.cache[generatorPath];

	return require(generatorPath)(context).then(() => (xml.match(/<loc>([^<]+)<\/loc>/g) || []).map((loc) => loc.replace(/<\/?loc>/g, "")));
};

describe("Sitemap generator", () => {
	before(() => {
		stubbed[path.join(process.cwd(), "app/models/content")] = contentModel;
		stubbed[path.join(process.cwd(), "app/helpers/gridfs")] = gridFS;
		stubbed[path.join(process.cwd(), "app/controllers/cache")] = cache;

		const variablesPath = require.resolve("../../../app/helpers/variables");

		require.cache[variablesPath] = {
			id: variablesPath,
			filename: variablesPath,
			loaded: true,
			exports: { get: () => variables }
		};

		originalLoad = Module._load;
		Module._load = function (request, parent, isMain) {
			return stubbed[request] || originalLoad.call(this, request, parent, isMain);
		};
	});

	after(() => {
		Module._load = originalLoad;
		delete require.cache[require.resolve("../../../app/helpers/variables")];
		delete require.cache[require.resolve("../../../app/helpers/sitemapGenerator")];
	});

	beforeEach(() => {
		queries = [];
		xml = "";
	});

	describe("Antwerpen Morgen", () => {
		it("Should list the participation pages of the app without the media page", () => generate("am").then((urls) => {
			expect(urls).to.include.members([`${BASE_AM}nl/doe-mee`, `${BASE_AM}nl/doe-mee/komende`, `${BASE_AM}nl/doe-mee/afgelopen`]);
			expect(urls).to.not.include(`${BASE_AM}nl/doe-mee/media`);
		}));

		it("Should list the fixed pages on the routes of the app", () => generate("am").then((urls) => {
			expect(urls).to.include.members([
				`${BASE_AM}nl/toekomstvisies`,
				`${BASE_AM}nl/over-ons`,
				`${BASE_AM}nl/archeologie-monumenten`,
				`${BASE_AM}nl/projecten`,
				`${BASE_AM}nl/op-kaart`
			]);
			expect(urls).to.not.include(`${BASE_AM}nl/nu-en-vroeger`);
		}));

		it("Should list the visions under toekomstvisies with the detail routes of the app", () => generate("am").then((urls) => {
			expect(urls).to.include.members(["tijdlijn", "doe-mee", "media", "visie"].map((suffix) => `${BASE_AM}nl/toekomstvisies/vision-a/${suffix}`));
			// note: /over only redirects to the default tab (/visie) in the AM app
			expect(urls).to.not.include(`${BASE_AM}nl/toekomstvisies/vision-a/over`);
			expect(urls.filter((url) => url.indexOf("/visies/") !== -1)).to.eql([]);
		}));

		it("Should list the detail pages and the about page on the routes of the app", () => generate("am").then((urls) => {
			expect(urls).to.include.members([
				`${BASE_AM}nl/archeologie/archeologie-a/over`,
				`${BASE_AM}nl/beleidsplannen/beleidsplan-a/over`,
				`${BASE_AM}nl/campagnes/campagne-a/over`,
				`${BASE_AM}nl/locaties/locatie-a/over`,
				`${BASE_AM}nl/publicaties/publicatie-a`,
				`${BASE_AM}nl/restauratieprojecten/restauratieproject-a/over`,
				`${BASE_AM}nl/stadsbouwmeester/stadsbouwmeester-a/over`,
				`${BASE_AM}nl/over-ons/about-a`
			]);
			expect(urls.filter((url) => /\/nl\/(beleidsplan|campagne|locatie|restauratieproject)\//.test(url))).to.eql([]);
		}));

		it("Should only ask for the projects of the website", () => generate("am").then((urls) => {
			const projectQuery = findQuery(CT.projects);

			expect(projectQuery["fields.medium.website"]).to.equal(true);
			expect(projectQuery).to.not.have.property("fields.medium.dgv-website");
			expect(urls).to.include(`${BASE_AM}nl/projecten/project-a/over`);
		}));
	});

	describe("De Grote Verbinding", () => {
		it("Should only ask for the projects of the website, not for the ringparken", () => generate("dgv").then((urls) => {
			const projectQuery = findQuery(CT.projects);
			const ringparkQuery = findQuery(CT.ringparken);

			expect(projectQuery["fields.medium.dgv-website"]).to.equal(true);
			expect(projectQuery).to.not.have.property("fields.medium.website");
			expect(ringparkQuery).to.not.have.property("fields.medium.dgv-website");
			expect(urls).to.include.members([`${BASE_DGV}nl/projecten/project-a/over`, `${BASE_DGV}nl/projecten/ringpark-a/over`]);
		}));

		it("Should list the participation pages of the app without the media page", () => generate("dgv").then((urls) => {
			expect(urls).to.include.members([`${BASE_DGV}nl/doe-mee`, `${BASE_DGV}nl/doe-mee/komende`, `${BASE_DGV}nl/doe-mee/afgelopen`]);
			expect(urls).to.not.include(`${BASE_DGV}nl/doe-mee/media`);
		}));
	});
});

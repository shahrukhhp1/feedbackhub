CREATE TABLE "organizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(60) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "promotions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"promoted_app_id" uuid NOT NULL,
	"audience_app_id" uuid,
	"platform" varchar(20) NOT NULL,
	"store_url" text NOT NULL,
	"icon_url" text,
	"image_url" text,
	"text" varchar(500),
	"is_published" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "promotions_platform_check" CHECK ("promotions"."platform" IN ('android', 'ios', 'web')),
	CONSTRAINT "promotions_no_self_target" CHECK ("promotions"."audience_app_id" <> "promotions"."promoted_app_id")
);
--> statement-breakpoint
ALTER TABLE "apps" ADD COLUMN "organization_id" uuid;
--> statement-breakpoint
ALTER TABLE "apps" ADD CONSTRAINT "apps_organization_id_id_unique" UNIQUE("organization_id","id");
--> statement-breakpoint
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_organization_promoted_app_fk" FOREIGN KEY ("organization_id","promoted_app_id") REFERENCES "public"."apps"("organization_id","id") ON DELETE restrict ON UPDATE restrict;
--> statement-breakpoint
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_organization_audience_app_fk" FOREIGN KEY ("organization_id","audience_app_id") REFERENCES "public"."apps"("organization_id","id") ON DELETE restrict ON UPDATE restrict;
--> statement-breakpoint
CREATE INDEX "promotions_catalog_idx" ON "promotions" USING btree ("organization_id","platform","is_published");
--> statement-breakpoint
CREATE UNIQUE INDEX "promotions_general_unique" ON "promotions" USING btree ("organization_id","platform","promoted_app_id") WHERE "promotions"."audience_app_id" IS NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX "promotions_targeted_unique" ON "promotions" USING btree ("organization_id","platform","promoted_app_id","audience_app_id") WHERE "promotions"."audience_app_id" IS NOT NULL;
--> statement-breakpoint
ALTER TABLE "apps" ADD CONSTRAINT "apps_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "apps_organization_id_idx" ON "apps" USING btree ("organization_id");

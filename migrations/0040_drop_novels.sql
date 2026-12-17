-- 移除小说功能：删除全部小说相关数据表，并移除访问统计中的小说字段。
DROP TABLE IF EXISTS `novel_note_votes`;--> statement-breakpoint
DROP TABLE IF EXISTS `novel_note_reports`;--> statement-breakpoint
DROP TABLE IF EXISTS `novel_note_likes`;--> statement-breakpoint
DROP TABLE IF EXISTS `novel_notes`;--> statement-breakpoint
DROP TABLE IF EXISTS `novel_bookmarks`;--> statement-breakpoint
DROP TABLE IF EXISTS `novel_reading_daily`;--> statement-breakpoint
DROP TABLE IF EXISTS `novel_progress`;--> statement-breakpoint
DROP TABLE IF EXISTS `novel_settings`;--> statement-breakpoint
DROP TABLE IF EXISTS `novel_chapters`;--> statement-breakpoint
DROP TABLE IF EXISTS `novel_mutes`;--> statement-breakpoint
DROP TABLE IF EXISTS `novel_score_logs`;--> statement-breakpoint
DROP TABLE IF EXISTS `novel_tag_links`;--> statement-breakpoint
DROP TABLE IF EXISTS `novel_tags`;--> statement-breakpoint
DROP TABLE IF EXISTS `novels`;--> statement-breakpoint
DROP INDEX IF EXISTS `page_views_novel_idx`;--> statement-breakpoint
ALTER TABLE `page_views` DROP COLUMN `novel_id`;--> statement-breakpoint
ALTER TABLE `page_views` DROP COLUMN `novel_chapter`;

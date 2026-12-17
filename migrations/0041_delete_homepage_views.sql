-- 访问统计不再计入首页，清理此前已记录的首页访问。
DELETE FROM `page_views` WHERE `path` = '/';

import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/blog-sitemap.js';
test('sitemap contains original articles, no duplicate links or press reviews',()=>{
 const xml=handler.renderSitemap([{slug:"article café",published_at:"2026-12-16T00:00:00Z"},{slug:"article café",published_at:"2026-12-16T00:00:00Z"},{slug:"extern",kind:"news_link"},{slug:"auto",auto_generated:true}]);
 assert.equal((xml.match(/<loc>/g)||[]).length,1);
 assert.match(xml,/article%20caf%C3%A9/);
 assert.match(xml,/<lastmod>2026-12-16<\/lastmod>/);
 assert.doesNotMatch(xml,/extern|\/auto</);
});

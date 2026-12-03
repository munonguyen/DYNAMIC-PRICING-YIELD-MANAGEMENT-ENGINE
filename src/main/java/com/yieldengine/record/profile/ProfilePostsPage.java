package com.yieldengine.record.profile;
import com.yieldengine.record.community.CommunityPostDto;
import java.util.List;
public record ProfilePostsPage(List<CommunityPostDto> items, String nextCursor, long total) { }

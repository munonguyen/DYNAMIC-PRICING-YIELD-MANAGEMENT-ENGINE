package com.yieldengine.repository.pagination;

import com.yieldengine.record.admin.AdminUserAccountDto;
import com.yieldengine.record.pagination.*;

public interface AdminUserPagePort {
    PageResponse<AdminUserAccountDto> pageUsers(
            String q, String status, String role, PageWindow window);
}

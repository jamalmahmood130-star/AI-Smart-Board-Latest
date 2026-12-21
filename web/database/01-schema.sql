SET XACT_ABORT ON;
GO
BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.users', N'U') IS NULL
CREATE TABLE dbo.users (
    id int IDENTITY(1,1) CONSTRAINT PK_users PRIMARY KEY,
    email nvarchar(254) NOT NULL CONSTRAINT UQ_users_email UNIQUE,
    name nvarchar(100) NOT NULL,
    password_hash nvarchar(255) NOT NULL,
    created_at datetime2(6) NOT NULL
);

IF OBJECT_ID(N'dbo.login_sessions', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.login_sessions (
        token_hash nvarchar(64) CONSTRAINT PK_login_sessions PRIMARY KEY,
        user_id int NOT NULL CONSTRAINT FK_sessions_user REFERENCES dbo.users(id) ON DELETE CASCADE,
        expires_at datetime2(6) NOT NULL
    );
    CREATE INDEX IX_sessions_expiry ON dbo.login_sessions(expires_at);
    CREATE INDEX IX_sessions_user ON dbo.login_sessions(user_id);
END;

IF OBJECT_ID(N'dbo.login_limits', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.login_limits (
        bucket nvarchar(64) CONSTRAINT PK_login_limits PRIMARY KEY,
        window_until datetime2(6) NOT NULL,
        attempts int NOT NULL CONSTRAINT CK_login_limits_attempts CHECK (attempts > 0)
    );
    CREATE INDEX IX_login_limits_expiry ON dbo.login_limits(window_until);
END;

IF OBJECT_ID(N'dbo.lectures', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.lectures (
        id nvarchar(36) CONSTRAINT PK_lectures PRIMARY KEY,
        user_id int NOT NULL CONSTRAINT FK_lectures_user REFERENCES dbo.users(id) ON DELETE CASCADE,
        title nvarchar(160) NOT NULL,
        subject nvarchar(20) NOT NULL CONSTRAINT CK_lectures_subject CHECK (subject IN (N'Maths', N'Physics', N'Chemistry', N'Biology')),
        revision int NOT NULL CONSTRAINT DF_lectures_revision DEFAULT 0,
        created_at datetime2(6) NOT NULL,
        updated_at datetime2(6) NOT NULL
    );
    CREATE INDEX IX_lectures_user_recent ON dbo.lectures(user_id, updated_at DESC);
END;

IF OBJECT_ID(N'dbo.lecture_pages', N'U') IS NULL
CREATE TABLE dbo.lecture_pages (
    lecture_id nvarchar(36) NOT NULL CONSTRAINT FK_pages_lecture REFERENCES dbo.lectures(id) ON DELETE CASCADE,
    page_id nvarchar(128) NOT NULL,
    position int NOT NULL CONSTRAINT CK_pages_position CHECK (position >= 0),
    title nvarchar(120) NOT NULL,
    document_json nvarchar(max) NOT NULL CONSTRAINT CK_pages_json CHECK (ISJSON(document_json) = 1),
    CONSTRAINT PK_lecture_pages PRIMARY KEY (lecture_id, page_id),
    CONSTRAINT UQ_lecture_pages_position UNIQUE (lecture_id, position)
);

IF OBJECT_ID(N'dbo.uploaded_files', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.uploaded_files (
        id nvarchar(36) CONSTRAINT PK_uploaded_files PRIMARY KEY,
        lecture_id nvarchar(36) NOT NULL CONSTRAINT FK_files_lecture REFERENCES dbo.lectures(id) ON DELETE CASCADE,
        original_name nvarchar(255) NOT NULL,
        media_type nvarchar(100) NOT NULL,
        stored_name nvarchar(100) NOT NULL CONSTRAINT UQ_files_stored_name UNIQUE,
        byte_count bigint NOT NULL CONSTRAINT CK_files_size CHECK (byte_count > 0),
        created_at datetime2(6) NOT NULL
    );
    CREATE INDEX IX_files_lecture ON dbo.uploaded_files(lecture_id);
END;

IF OBJECT_ID(N'dbo.recordings', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.recordings (
        id nvarchar(36) CONSTRAINT PK_recordings PRIMARY KEY,
        lecture_id nvarchar(36) NOT NULL CONSTRAINT FK_recordings_lecture REFERENCES dbo.lectures(id) ON DELETE CASCADE,
        state nvarchar(20) NOT NULL CONSTRAINT CK_recordings_state CHECK (state IN (N'queued', N'processing', N'ready', N'failed')),
        source_name nvarchar(100) NOT NULL,
        video_name nvarchar(100) NULL,
        transcript nvarchar(max) NULL,
        created_at datetime2(6) NOT NULL
    );
    CREATE INDEX IX_recordings_lecture ON dbo.recordings(lecture_id);
END;

COMMIT TRANSACTION;
GO

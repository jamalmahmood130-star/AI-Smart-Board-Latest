SET XACT_ABORT ON;
GO
IF COL_LENGTH(N'dbo.recordings', N'processing_at') IS NULL
    ALTER TABLE dbo.recordings ADD processing_at datetime2(6) NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.recordings') AND name = N'IX_recordings_queue')
    CREATE INDEX IX_recordings_queue ON dbo.recordings(state, created_at, processing_at);
GO

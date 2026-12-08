-- Разовая очистка staging/прода: тестовые авторы QA (qa1796469373531, qa_mxaa71qk, qa692494)
-- удаляются так же, как при удалении страницы автора (AccountService.deleteAccount):
-- посты и файлы удалены, подписки на них завершены, тарифы в архиве, профиль обезличен.
-- Сами аккаунты пользователей не трогаем. На базе без этих авторов ничего не меняет.
-- Файлы в хранилище/Mux остаются без записей (тестовые, мелкие).

UPDATE "Subscription"
SET "status" = 'expired', "cancelAtPeriodEnd" = true, "currentPeriodEnd" = now(), "paymentMethodId" = NULL
WHERE "creatorId" IN (SELECT "id" FROM "CreatorProfile" WHERE "handle" IN ('qa1796469373531', 'qa_mxaa71qk', 'qa692494') AND "deletedAt" IS NULL
) AND "status" <> 'expired';

DELETE FROM "Post" WHERE "creatorId" IN (SELECT "id" FROM "CreatorProfile" WHERE "handle" IN ('qa1796469373531', 'qa_mxaa71qk', 'qa692494') AND "deletedAt" IS NULL
);
DELETE FROM "Media" WHERE "creatorId" IN (SELECT "id" FROM "CreatorProfile" WHERE "handle" IN ('qa1796469373531', 'qa_mxaa71qk', 'qa692494') AND "deletedAt" IS NULL
);

UPDATE "Tier" SET "isArchived" = true WHERE "creatorId" IN (SELECT "id" FROM "CreatorProfile" WHERE "handle" IN ('qa1796469373531', 'qa_mxaa71qk', 'qa692494') AND "deletedAt" IS NULL
);
UPDATE "PayoutCard" SET "removedAt" = now()
WHERE "creatorId" IN (SELECT "id" FROM "CreatorProfile" WHERE "handle" IN ('qa1796469373531', 'qa_mxaa71qk', 'qa692494') AND "deletedAt" IS NULL
) AND "removedAt" IS NULL;

-- Последним: до него остальные шаги находят авторов по handle.
UPDATE "CreatorProfile"
SET "handle" = 'deleted_' || "id", "displayName" = 'Удалённый автор', "bio" = '',
    "avatarUrl" = NULL, "coverUrl" = NULL, "deletedAt" = now()
WHERE "handle" IN ('qa1796469373531', 'qa_mxaa71qk', 'qa692494') AND "deletedAt" IS NULL;

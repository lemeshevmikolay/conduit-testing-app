import { useParams } from "react-router-dom";
import ArticlesPagination from "../../components/ArticlesPagination";
import ArticlesPreview from "../../components/ArticlesPreview";
import useArticleList from "../../hooks/useArticles";

function ProfileFavArticles() {
  const { username } = useParams();

  const { articles, articlesCount, loading, error, setArticlesData } = useArticleList({
    location: "favorites",
    username,
  });

  return (
    <>
      <h1 className="visually-hidden">{username}&apos;s favorited articles</h1>
      {loading ? (
        <div className="article-preview" role="status" aria-live="polite" aria-busy="true">
          <em>Loading {username} favorites articles...</em>
        </div>
      ) : error ? (
        <p className="interaction-error" role="alert">{error}</p>
      ) : articles.length > 0 ? (
        <>
          <ArticlesPreview
            articles={articles}
            loading={loading}
            updateArticles={setArticlesData}
          />

          <ArticlesPagination
            articlesCount={articlesCount}
            location="favorites"
            updateArticles={setArticlesData}
            username={username}
          />
        </>
      ) : (
        <div className="article-preview">{username} doesn&apos;t have favorites.</div>
      )}
    </>
  );
}

export default ProfileFavArticles;

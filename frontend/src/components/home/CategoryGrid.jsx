import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getCategories } from "../../api/catalog";
import Button from "../ui/Button";
import CategoryCard from "../ui/CategoryCard";
import Section from "../ui/Section";
import SectionHeader from "../ui/SectionHeader";
import { categories as curatedCategories } from "../../data/mockData";
import { flattenToLeafCategories } from "../../utils/categories";
import { mergeCategoriesWithRealData } from "../../utils/categoryImages";
import styles from "./CategoryGrid.module.css";

export default function CategoryGrid() {
  const [realCategories, setRealCategories] = useState([]);

  useEffect(() => {
    let cancelled = false;
    getCategories()
      .then((fetched) => {
        if (!cancelled) setRealCategories(flattenToLeafCategories(fetched));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const categories = mergeCategoriesWithRealData(curatedCategories, realCategories);

  return (
    <Section id="categories" tone="muted" ariaLabelledBy="categories-title">
      <SectionHeader
        titleId="categories-title"
        eyebrow="Shop by category"
        title="Everything your brand can be printed on"
        description="Apparel, drinkware, stationery, bags and gifting — all customizable with your logo."
        action={
          // No dedicated categories page exists — /products lists (and
          // filters by) every real category already, so it's the correct
          // target rather than a route built just for this button.
          <Button as={Link} to="/products" variant="secondary" size="md" trailingIcon="arrowRight">
            View all categories
          </Button>
        }
      />

      <ul className={styles.grid}>
        {categories.map((category) => (
          <li key={category.id}>
            <CategoryCard category={category} />
          </li>
        ))}
      </ul>
    </Section>
  );
}

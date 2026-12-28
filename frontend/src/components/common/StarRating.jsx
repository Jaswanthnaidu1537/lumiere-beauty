import React from 'react';
import { FiStar } from 'react-icons/fi';

const StarRating = ({ rating = 5, size = 'md' }) => {
  const iconSize = size === 'sm' ? 'w-3.5 h-3.5' : size === 'lg' ? 'w-5 h-5' : 'w-4 h-4';

  return (
    <div className="flex items-center space-x-0.5">
      {[1, 2, 3, 4, 5].map((star) => {
        const isFilled = star <= Math.floor(rating);
        const isHalf = star === Math.ceil(rating) && rating % 1 !== 0;

        return (
          <FiStar
            key={star}
            className={`${iconSize} ${
              isFilled || isHalf ? 'fill-gold text-gold' : 'text-gray-300'
            }`}
          />
        );
      })}
    </div>
  );
};

export default StarRating;

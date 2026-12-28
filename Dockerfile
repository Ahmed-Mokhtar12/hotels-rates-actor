FROM apify/actor-node:22
COPY package*.json ./
RUN npm install --omit=dev --omit=optional && rm -rf ~/.npm
COPY . ./
CMD npm start --silent

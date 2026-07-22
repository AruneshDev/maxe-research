#pragma once
#include "Agent.h"

#include <fstream>
#include "ExchangeAgentMessagePayloads.h"

class DepthLogAgent : public Agent {
public:
	DepthLogAgent(const Simulation* simulation);
	DepthLogAgent(const Simulation* simulation, const std::string& name);

	void configure(const pugi::xml_node& node, const std::string& configurationPath);

	// Inherited via Agent
	void receiveMessage(const MessagePtr& msg) override;
private:
	std::string m_exchange;

	std::ofstream m_outputFile;
	unsigned int m_depth;
	Timestamp m_aggregationPeriod;
	Timestamp computeNextAggregation(Timestamp current) const;
	void logData(const std::string& side, std::shared_ptr<RetrieveBookResponsePayload> bookData);
};
